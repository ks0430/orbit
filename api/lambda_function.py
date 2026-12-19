"""Orbit API: one Lambda behind a function URL.

Auth: every call carries `Authorization: Bearer <Cognito access token>` from the orbit user pool.
The token is checked here (RS256 against the pool's JWKS, issuer, client id, expiry, token_use);
the user's `sub` picks their partition, so each user only ever sees their own rows.

Storage: DynamoDB table `orbit` (on demand), partition key `pk`, sort key `sk`.
  pk="user#<sub>"  sk="note#<id>"   body, created (ms), updated (ms), deleted (bool), status ("todo" | "doing" | "done", optional),
                                    at (ms, optional: where a note moved to another day stands; absent = created),
                                    log (optional: up to 40 events, oldest first, each {t (ms), k: "status", s?: status}
                                    or {t (ms), k: "move", from (ms)}; anything else in it is dropped),
                                    timed (true only: `at` is a clock time the user set; absent = any time on its day),
                                    repeat (optional: {every: "day" | "week" | "month" | "quarter" | "year", n?: 2..99,
                                    d?: 29..31 the day of the month it is meant for}; anything else is dropped),
                                    star (true only: important)
  pk="user#<sub>"  sk="tag#<name>"  state ("keep" | "archived"), merged_into, color ("#RRGGBB", optional), updated, deleted
  pk="user#<sub>"  sk="profile"     email, first_seen

Sync is last-write-wins on `updated` (ms); deletes are soft (deleted=true, kept so other devices learn of them).

Routes:
  GET  /me                      who this token is
  POST /sync {since, changes}   upsert my changes (newer wins), return everything changed on the server since `since`
  GET  /notes                   all my notes (incl. soft-deleted), for scripts
  POST /ai/titles {sessions}    hook: session titles; M1 returns null titles (the app uses its local fallback)
  POST /ai/summary {tag, notes} hook: one-line tag summary; M1 returns null
"""
import base64
import hashlib
import json
import os
import time
import urllib.request
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key

REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
TABLE = boto3.resource("dynamodb").Table(os.environ.get("TABLE", "orbit"))
POOL_ID = os.environ.get("POOL_ID", "")
CLIENT_ID = os.environ.get("CLIENT_ID", "")
ISSUER = f"https://cognito-idp.{REGION}.amazonaws.com/{POOL_ID}"

NOTE_FIELDS = {"body", "created", "updated", "deleted", "status", "at", "log", "timed", "repeat", "star"}
TAG_FIELDS = {"state", "merged_into", "color", "updated", "deleted"}
STATUSES = {"todo", "doing", "done"}
REPEATS = {"day", "week", "month", "quarter", "year"}
MAX_BODY = 20000
MAX_LOG = 40
MAX_CHANGES = 500


def _json(obj, status=200):
    def conv(o):
        if isinstance(o, Decimal):
            return int(o) if o == o.to_integral_value() else float(o)
        raise TypeError(type(o))
    return {"statusCode": status, "headers": {"content-type": "application/json"},
            "body": json.dumps(obj, default=conv, ensure_ascii=False)}


# ---- JWT (RS256) with the standard library only ----
_JWKS = {"at": 0, "keys": {}}


def _b64(s):
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def _keys():
    if time.time() - _JWKS["at"] > 3600 or not _JWKS["keys"]:
        with urllib.request.urlopen(f"{ISSUER}/.well-known/jwks.json", timeout=5) as r:
            data = json.load(r)
        _JWKS["keys"] = {k["kid"]: k for k in data["keys"]}
        _JWKS["at"] = time.time()
    return _JWKS["keys"]


# DER prefix of DigestInfo for SHA-256 (PKCS#1 v1.5)
_SHA256_PREFIX = bytes.fromhex("3031300d060960864801650304020105000420")


def _rsa_ok(key, signing_input, sig):
    n = int.from_bytes(_b64(key["n"]), "big")
    e = int.from_bytes(_b64(key["e"]), "big")
    k = (n.bit_length() + 7) // 8
    if len(sig) != k:
        return False
    em = pow(int.from_bytes(sig, "big"), e, n).to_bytes(k, "big")
    t = _SHA256_PREFIX + hashlib.sha256(signing_input).digest()
    expected = b"\x00\x01" + b"\xff" * (k - len(t) - 3) + b"\x00" + t
    return em == expected


def verify(token, now=None):
    """the claims of a valid Cognito access token for our app client, else None"""
    try:
        h64, p64, s64 = token.split(".")
        header = json.loads(_b64(h64))
        claims = json.loads(_b64(p64))
    except Exception:
        return None
    if header.get("alg") != "RS256":
        return None
    key = _keys().get(header.get("kid"))
    if not key or not _rsa_ok(key, f"{h64}.{p64}".encode(), _b64(s64)):
        return None
    now = now or time.time()
    if claims.get("iss") != ISSUER or claims.get("token_use") != "access" or claims.get("client_id") != CLIENT_ID:
        return None
    if claims.get("exp", 0) < now:
        return None
    return claims


# ---- data ----
def _ms(v):
    """a time in ms as an int, or None (no bools, no words, nothing negative or beyond what DynamoDB holds)"""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or not 0 < v < 1e15:
        return None
    return int(v)


def _log(v):
    """a note's log with only the events and keys we know, the newest MAX_LOG of them"""
    out = []
    for e in v if isinstance(v, list) else []:
        t = _ms(e.get("t")) if isinstance(e, dict) else None
        if t is None:
            continue
        if e.get("k") == "status":
            s = e.get("s")
            if s is None:
                out.append({"t": t, "k": "status"})  # the status was taken off
            elif isinstance(s, str) and s in STATUSES:
                out.append({"t": t, "k": "status", "s": s})
        elif e.get("k") == "move" and _ms(e.get("from")) is not None:
            out.append({"t": t, "k": "move", "from": _ms(e.get("from"))})
    return out[-MAX_LOG:]


def _whole(v, lo, hi):
    """a whole number from lo to hi as an int, or None (no bools, no words, no fractions)"""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or v != int(v) or not lo <= v <= hi:
        return None
    return int(v)


def _repeat(v):
    """a note's repeat rule with only the keys we know, or None: {every, n? (2..99), d? (29..31, not for days and weeks)}"""
    if not isinstance(v, dict) or not isinstance(v.get("every"), str) or v["every"] not in REPEATS:
        return None
    out = {"every": v["every"]}
    n, d = _whole(v.get("n"), 2, 99), _whole(v.get("d"), 29, 31)
    if n is not None:
        out["n"] = n
    if d is not None and v["every"] not in ("day", "week"):
        out["d"] = d
    return out


def _clean(kind, c):
    fields = NOTE_FIELDS if kind == "note" else TAG_FIELDS
    out = {k: v for k, v in c.items() if k in fields}
    if kind == "note":
        out["body"] = str(out.get("body", ""))[:MAX_BODY]
        out["created"] = int(out.get("created") or 0)
        if out.get("status") not in STATUSES:
            out.pop("status", None)
        at, log = _ms(out.pop("at", None)), _log(out.pop("log", None))
        if at is not None:
            out["at"] = at
        if log:
            out["log"] = log
        timed, star, repeat = out.pop("timed", None), out.pop("star", None), _repeat(out.pop("repeat", None))
        if timed is True and at is not None:  # a clock time is the time of `at`
            out["timed"] = True
        if star is True:
            out["star"] = True
        if repeat:
            out["repeat"] = repeat
    else:
        color = out.get("color")
        if not (isinstance(color, str) and len(color) == 7 and color[0] == "#" and all(ch in "0123456789abcdefABCDEF" for ch in color[1:])):
            out.pop("color", None)
    out["updated"] = int(out.get("updated") or 0)
    out["deleted"] = bool(out.get("deleted", False))
    return out


def _put_newer(pk, sk, item):
    """write only if this version is newer than what is stored (last write wins)"""
    try:
        TABLE.put_item(Item={"pk": pk, "sk": sk, **item},
                       ConditionExpression="attribute_not_exists(pk) OR #u < :u",
                       ExpressionAttributeNames={"#u": "updated"}, ExpressionAttributeValues={":u": item["updated"]})
        return True
    except TABLE.meta.client.exceptions.ConditionalCheckFailedException:
        return False


def _all(pk):
    out, kw = [], {"KeyConditionExpression": Key("pk").eq(pk)}
    while True:
        r = TABLE.query(**kw)
        out += r["Items"]
        if "LastEvaluatedKey" not in r:
            return out
        kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]


def _row(i):
    kind, _, id_ = i["sk"].partition("#")
    if kind not in ("note", "tag"):
        return None
    r = {k: v for k, v in i.items() if k not in ("pk", "sk")}
    r["kind"] = kind
    r["id"] = id_
    return r


def sync(pk, body):
    since = int(body.get("since") or 0)
    changes = body.get("changes") or []
    if not isinstance(changes, list) or len(changes) > MAX_CHANGES:
        return _json({"error": f"changes must be a list of at most {MAX_CHANGES}"}, 400)
    now = int(time.time() * 1000)
    accepted, sent = 0, set()
    for c in changes:
        kind, id_ = c.get("kind"), str(c.get("id", ""))
        if kind not in ("note", "tag") or not id_ or len(id_) > 200:
            continue
        item = _clean(kind, c)
        item["updated"] = min(item["updated"], now + 60000)  # no notes from the far future
        if _put_newer(pk, f"{kind}#{id_}", item):
            accepted += 1
            sent.add((kind, id_, item["updated"]))
    rows = [r for r in (_row(i) for i in _all(pk)) if r and int(r.get("updated", 0)) > since]
    rows = [r for r in rows if (r["kind"], r["id"], int(r["updated"])) not in sent]
    return _json({"now": now, "accepted": accepted, "changes": rows})


def handler(event, context):
    http = event.get("requestContext", {}).get("http", {})
    method, path = http.get("method", "GET"), http.get("path", "/")
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    if method == "OPTIONS":
        return _json({})
    if path == "/health":
        return _json({"ok": True})
    auth = headers.get("authorization", "")
    claims = verify(auth[7:]) if auth.startswith("Bearer ") else None
    if not claims:
        return _json({"error": "sign in again"}, 401)
    pk = f"user#{claims['sub']}"
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode()
    try:
        body = json.loads(raw) if raw else {}
    except ValueError:
        return _json({"error": "bad json"}, 400)

    if path == "/me" and method == "GET":
        return _json({"sub": claims["sub"], "username": claims.get("username")})
    if path == "/sync" and method == "POST":
        return sync(pk, body)
    if path == "/notes" and method == "GET":
        return _json({"notes": [r for r in (_row(i) for i in _all(pk)) if r and r["kind"] == "note"]})
    # AI hooks: the app calls these and falls back to local titles when they return null.
    # To turn on: call Claude Haiku here with a personal Anthropic key from SSM (none exists yet).
    if path == "/ai/titles" and method == "POST":
        return _json({"titles": [None for _ in body.get("sessions", [])], "ai": False})
    if path == "/ai/summary" and method == "POST":
        return _json({"summary": None, "ai": False})
    return _json({"error": f"no route {method} {path}"}, 404)
