"""Orbit API: one Lambda behind a function URL.

Auth: every call carries `Authorization: Bearer <Cognito access token>` from the orbit user pool.
The token is checked here (RS256 against the pool's JWKS, issuer, client id, expiry, token_use);
the user's `sub` picks their partition, so each user only ever sees their own rows.

Storage: DynamoDB table `orbit` (on demand), partition key `pk`, sort key `sk`.
  pk="user#<sub>"  sk="note#<id>"   body, created (ms), updated (ms), deleted (bool), status ("todo" | "doing" | "done", optional),
                                    at (ms, optional: where a note moved to another day stands; absent = created),
                                    log (optional: up to 40 events, oldest first, each {t (ms), k: "status", s?: status}
                                    or {t (ms), k: "move", from (ms)}; anything else in it is dropped),
                                    files (optional: up to 10 attachments, each {id, name, type, size, w?, h?, thumb?};
                                    anything else in it is dropped. The bytes are in S3, see below),
                                    timed (true only: `at` is a clock time the user set; absent = any time on its day),
                                    repeat (optional: {every: "day" | "week" | "month" | "quarter" | "year", n?: 2..99,
                                    d?: 29..31 the day of the month it is meant for}; anything else is dropped),
                                    star (true only: important),
                                    alert (optional, only with `at`: "day" | "1h" | "1d" | "1w", when a reminder rings;
                                    api/alerts.py sends the email for it)
  pk="user#<sub>"  sk="tag#<name>"  state ("keep" | "archived"), merged_into, color ("#RRGGBB", optional), updated, deleted
  pk="user#<sub>"  sk="view#<id>"   a saved view: name, filter {tags: [names], statuses: ["todo" | "doing" | "done" | "none"],
                                    star: bool}, span ("day" | "week" | "month" | "all", optional), order, updated, deleted
  pk="user#<sub>"  sk="mark#<id>"   a day mark (an icon and a short name on a calendar day): name, icon (a line icon's key or
                                    one emoji), color ("#RRGGBB", optional), from (day "YYYY-MM-DD"), to (its last day, optional:
                                    several days), yearly (true only: it comes back every year), updated, deleted
  pk="user#<sub>"  sk="day#<YYYY-MM-DD>"   a day crossed off by hand: crossed (true, or false = not crossed though it has
                                    passed; absent = as the app's own setting says), updated, deleted
  pk="user#<sub>"  sk="book#<id>", "quest#<book>.<id>"   a quest book's words (EV0-149), written by agents (api/quests.py). The
                                    app only reads them
  pk="user#<sub>"  sk="tick#<book>.<id>"   what was done in a quest: done and steps {step id: ...}, each a time in ms,
                                    plus = done then, minus = undone then. Two devices' changes are merged field by
                                    field (the later one stands); updated = when it got here
  pk="user#<sub>"  sk="profile"     email, first_seen
  pk="user#<sub>"  sk="settings"    emailAlerts (bool, absent = on), tz (IANA time zone), lang ("en" | "zh"), updated
  pk="user#<sub>"  sk="sent#<note id>#<ms>"   an alert email that went out (api/alerts.py), so it goes once

Sync is last-write-wins on `updated` (ms); deletes are soft (deleted=true, kept so other devices learn of them).
A change replaces the whole row: a field the client leaves out (status, at, log, files) is gone afterwards. The app sends
a note with every field it got from here, so an app version that does not know a field still carries it along.

Files: the private bucket FILES_BUCKET (infra/files.sh). An attachment is `u/<sub>/<file id>/<name>`, its small picture
`u/<sub>/<file id>/thumb.jpg`. Nothing in it is public and the bytes never pass through here: the app asks for a
short-lived signed address to send a file to (its exact size and type are part of the signature, so nothing bigger or
of another kind can be sent to it) or to read one from. A key is always built here from the caller's own `sub`, the
file's id and its name: a key is never taken from the client, so nobody can reach another user's files.

Routes:
  GET  /me                      who this token is
  POST /sync {since, changes}   upsert my changes (newer wins), return everything changed on the server since `since`,
                                and `kinds`: the kinds of rows kept here (an app keeps a row of another kind to send later)
  GET  /notes                   all my notes (incl. soft-deleted), for scripts
  POST /files/upload {files: [{id, name, type, size, thumb?, thumbSize?}]}   (at most 10)
                                -> {files: [{id, name, type, size, url, thumbUrl?}], expires}: where to PUT each one
                                (with exactly this content-type and size; the thumb is image/jpeg of thumbSize bytes)
  POST /files/links {files: [{id, name, thumb?, download?}]}                 (at most 60)
                                -> {links: [{id, thumb, download, url}], expires}: where to GET each one for the next
                                hour. Pictures open in the browser, anything else (and `download`) comes as a download
  GET  /settings                {emailAlerts, tz, lang, email: "verified" | "pending" | "none" | "unknown"}: the reminder
                                email switch, and whether the account's own address can be written to (SES)
  POST /settings {emailAlerts?, tz?, lang?, verify?}   change them; verify=true asks SES to send the confirmation mail
                                to the account's own address (never another one). Returns what GET returns
  POST /account/delete {confirm: "DELETE"}   delete this account for good (App Store 5.1.1(v)): every row under my
                                pk (notes, tags, views, marks, days, profile, settings, sent alerts), every file under
                                `u/<sub>/`, then the user in the pool. Who it is comes only from the token. Safe to call
                                again after a partial run (the user goes last, and one already gone counts as done)
  GET  /agents                  the keys I made for agents: {agents: [{id, name, made, used}]} (api/agents.py)
  POST /agents {name}           -> {key, agent}: a new key, said this once
  POST /agents/remove {id}      that key stops at once
  POST /quests/undo {book, change}   take back what an agent did last; 409 if that is another change by now
  /mcp                          for agents, with such a key instead of a sign-in: my quest books and nothing else
  POST /ai/titles {sessions}    hook: session titles; M1 returns null titles (the app uses its local fallback)
  POST /ai/summary {tag, notes} hook: one-line tag summary; M1 returns null
"""
import base64
import hashlib
import json
import os
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from botocore.config import Config

import agents

REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
TABLE = boto3.resource("dynamodb").Table(os.environ.get("TABLE", "orbit"))
POOL_ID = os.environ.get("POOL_ID", "")
CLIENT_ID = os.environ.get("CLIENT_ID", "")
ISSUER = f"https://cognito-idp.{REGION}.amazonaws.com/{POOL_ID}"

FILES_BUCKET = os.environ.get("FILES_BUCKET", "")

NOTE_FIELDS = {"body", "created", "updated", "deleted", "status", "at", "log", "files", "timed", "repeat", "star", "alert"}
ALERTS = {"day", "1h", "1d", "1w"}
TAG_FIELDS = {"state", "merged_into", "color", "updated", "deleted"}
VIEW_FIELDS = {"name", "filter", "span", "order", "picture", "pinned", "tucked", "updated", "deleted"}
MARK_FIELDS = {"name", "icon", "color", "from", "to", "yearly", "updated", "deleted"}
DAY_FIELDS = {"crossed", "updated", "deleted"}
KINDS = ("note", "tag", "view", "mark", "day", "book", "quest", "tick")
READ_ONLY = ("book", "quest")  # an app never writes these
MAX_MARK_NAME = 60
MAX_TICKS = 60  # steps remembered of one quest, with those an agent has taken out since
_QUEST = re.compile(r"[a-z0-9][a-z0-9-]{0,39}\.[a-z0-9][a-z0-9-]{0,39}")
_STEP = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
MAX_ICON = 16  # a line icon's key, or one emoji (a flag or a family is several code points)
_DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
SPANS = {"day", "week", "month", "all"}
VIEW_STATUSES = ("todo", "doing", "done", "none")
MAX_VIEW_NAME = 60
MAX_VIEW_TAGS = 40
STATUSES = {"todo", "doing", "done"}
REPEATS = {"day", "week", "month", "quarter", "year"}
MAX_BODY = 20000
MAX_LOG = 40
MAX_CHANGES = 500
MAX_FILES = 10  # on one note, and in one /files/upload call
MAX_LINKS = 60  # in one /files/links call
MAX_FILE = 25 * 1024 * 1024
MAX_THUMB = 300 * 1024
MAX_NAME = 120
MAX_SIDE = 100000  # a picture's width or height in px
UPLOAD_TTL = 600  # seconds an address to send a file to is good for
LINK_TTL = 3600  # and one to read it from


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


def _view_filter(v):
    """a view's filter with only what we know: tags (names, once each), statuses (known ones, in their order), star"""
    v = v if isinstance(v, dict) else {}
    tags, seen = [], set()
    for t in v.get("tags") if isinstance(v.get("tags"), list) else []:
        if not isinstance(t, str):
            continue
        t = t.strip().lstrip("#")[:MAX_VIEW_NAME]
        if t and t.lower() not in seen:
            seen.add(t.lower())
            tags.append(t)
        if len(tags) == MAX_VIEW_TAGS:
            break
    st = v.get("statuses") if isinstance(v.get("statuses"), list) else []
    return {"tags": tags, "statuses": [s for s in VIEW_STATUSES if s in st], "star": v.get("star") is True}


def _picture(v):
    """a chat's picture (EV0-142) with only what we know: a photo from the file store, an emoji, a colour; None = none"""
    v, out = v if isinstance(v, dict) else {}, {}
    file, emoji = _files([v.get("file")]), _plain(v.get("emoji"), MAX_ICON)
    if file:
        out["file"] = file[0]
    if emoji:
        out["emoji"] = emoji
    if _hex(v.get("color")):
        out["color"] = v["color"].upper()
    return out or None


def _clean_view(c):
    out = {k: v for k, v in c.items() if k in VIEW_FIELDS}
    if "picture" in out:  # None is said too: back to the picture it gets by itself
        out["picture"] = _picture(out["picture"])
    for k in ("pinned", "tucked"):
        if not isinstance(out.get(k), bool):
            out.pop(k, None)
    out["name"] = str(out.get("name") or "").strip()[:MAX_VIEW_NAME]
    out["filter"] = _view_filter(out.get("filter"))
    if not isinstance(out.get("span"), str) or out["span"] not in SPANS:
        out.pop("span", None)
    order = out.get("order")
    out["order"] = int(order) if not isinstance(order, bool) and isinstance(order, (int, float)) and order == order and abs(order) < 1e6 else 0
    out["updated"] = int(out.get("updated") or 0)
    out["deleted"] = bool(out.get("deleted", False))
    return out


def _hex(v):
    return isinstance(v, str) and len(v) == 7 and v[0] == "#" and all(ch in "0123456789abcdefABCDEF" for ch in v[1:])


def _day(v):
    """a day as "YYYY-MM-DD", or None"""
    return v if isinstance(v, str) and _DAY.fullmatch(v) else None


def _plain(v, most):
    """words without control or invisible characters, trimmed, at most `most` characters"""
    s = v if isinstance(v, str) else ""
    s = "".join(ch for ch in s if unicodedata.category(ch)[0] != "C" or ch == "\u200d" or ch == "\ufe0f")
    return s.strip()[:most]


def _clean_mark(c):
    out = {"name": _plain(c.get("name"), MAX_MARK_NAME), "icon": _plain(c.get("icon"), MAX_ICON)}
    if _hex(c.get("color")):
        out["color"] = c["color"]
    start, end = _day(c.get("from")), _day(c.get("to"))
    out["from"] = start or ""
    if start and end and end > start:
        out["to"] = end
    if c.get("yearly") is True:
        out["yearly"] = True
    out["updated"] = int(c.get("updated") or 0)
    out["deleted"] = bool(c.get("deleted", False))
    return out


def _clean_day(c):
    out = {}
    if isinstance(c.get("crossed"), bool):
        out["crossed"] = c["crossed"]
    out["updated"] = int(c.get("updated") or 0)
    out["deleted"] = bool(c.get("deleted", False))
    return out


def _said(v):
    """a time with its sign (plus = done then, minus = undone then) as an int, or None"""
    if isinstance(v, bool) or not isinstance(v, (int, float, Decimal)):
        return None
    t = _ms(float(abs(v)))
    return None if t is None else t if v > 0 else -t


def _clean_tick(c, now):
    """only known fields; nothing said in the far future, or it could never be unsaid"""
    near = lambda t: max(-now - 60000, min(now + 60000, t))
    out, steps = {}, c.get("steps") if isinstance(c.get("steps"), dict) else {}
    if _said(c.get("done")) is not None:
        out["done"] = near(_said(c["done"]))
    steps = {k: near(_said(v)) for k, v in steps.items() if isinstance(k, str) and _STEP.fullmatch(k) and _said(v) is not None}
    if steps:
        out["steps"] = dict(sorted(steps.items(), key=lambda e: -abs(e[1]))[:MAX_TICKS])
    return out


def _put_tick(pk, id_, item, now):
    """what this device said put together with what is stored: for each thing, what was said last"""
    sk, later = f"tick#{id_}", lambda a, b: a if b is None or (a is not None and abs(a) >= abs(b)) else b
    for _ in range(6):
        row = TABLE.get_item(Key={"pk": pk, "sk": sk}, ConsistentRead=True).get("Item") or {}
        old = _clean_tick(row, 10 ** 15)
        new, a, b = {}, old.get("steps", {}), item.get("steps", {})
        done = later(old.get("done"), item.get("done"))
        if done is not None:
            new["done"] = done
        if a or b:
            new["steps"] = {k: later(a.get(k), b.get(k)) for k in {**a, **b}}
        if row and new == old:
            return True
        if _put_newer(pk, sk, {**_clean_tick(new, 10 ** 15), "updated": max(now, int(row.get("updated") or 0) + 1), "deleted": False}):
            return True
    return False  # the app sends it again


def _clean(kind, c):
    if kind == "view":
        return _clean_view(c)
    if kind == "mark":
        return _clean_mark(c)
    if kind == "day":
        return _clean_day(c)
    fields = NOTE_FIELDS if kind == "note" else TAG_FIELDS
    out = {k: v for k, v in c.items() if k in fields}
    if kind == "note":
        out["body"] = str(out.get("body", ""))[:MAX_BODY]
        out["created"] = int(out.get("created") or 0)
        if out.get("status") not in STATUSES:
            out.pop("status", None)
        at, log, files = _ms(out.pop("at", None)), _log(out.pop("log", None)), _files(out.pop("files", None))
        if at is not None:
            out["at"] = at
        if log:
            out["log"] = log
        if files:
            out["files"] = files
        timed, star, repeat = out.pop("timed", None), out.pop("star", None), _repeat(out.pop("repeat", None))
        if timed is True and at is not None:  # a clock time is the time of `at`
            out["timed"] = True
        if star is True:
            out["star"] = True
        if repeat:
            out["repeat"] = repeat
        alert = out.pop("alert", None)
        if isinstance(alert, str) and alert in ALERTS and at is not None:  # an alert rings on the note's day
            out["alert"] = alert
    else:
        if not _hex(out.get("color")):
            out.pop("color", None)
    out["updated"] = int(out.get("updated") or 0)
    out["deleted"] = bool(out.get("deleted", False))
    return out


# ---- files ----
_FILE_ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")  # all three: fullmatch, a "$" would let a line end through
_SUB = re.compile(r"[A-Za-z0-9-]{1,64}")
_MIME = re.compile(r"[a-z0-9][a-z0-9!#$&^_.+-]{0,62}/[a-z0-9][a-z0-9!#$&^_.+-]{0,62}")
# kinds a browser shows by itself; SVG is not one of them here (it can carry scripts): it comes as a download
INLINE = {"jpg", "jpeg", "png", "gif", "webp", "avif", "bmp"}
THUMB = "thumb.jpg"


def _file_id(v):
    """a file's id as the app makes it (a uuid, lower case), or None"""
    return v if isinstance(v, str) and _FILE_ID.fullmatch(v) else None


def _safe_name(v):
    """a file's name as it is kept and as it stands in its key: no folders, no control or invisible characters, at most
    MAX_NAME characters (the ending stays), never empty and never the thumb's own name. Cleaning a clean name changes nothing"""
    s = v.replace("\\", "/").rsplit("/", 1)[-1] if isinstance(v, str) else ""
    s = "".join(ch for ch in s if unicodedata.category(ch)[0] != "C" and unicodedata.category(ch) not in ("Zl", "Zp"))
    s = unicodedata.normalize("NFC", s).strip(" .")
    if len(s) > MAX_NAME:
        stem, dot, ext = s.rpartition(".")
        s = (stem[: MAX_NAME - len(ext) - 1] + "." + ext) if dot and 0 < len(ext) <= 16 else s[:MAX_NAME]
        s = s.strip(" .")
    if not s:
        return "file"
    return "_" + s[: MAX_NAME - 1] if s.lower() == THUMB else s


def _mime(v):
    """a content type we are willing to sign (no parameters, lower case), else the neutral one"""
    s = v.strip().lower() if isinstance(v, str) else ""
    return s if _MIME.fullmatch(s) else "application/octet-stream"


def _size(v, most):
    """a size in bytes as an int from 1 to `most`, or None"""
    if isinstance(v, bool) or not isinstance(v, (int, float, Decimal)) or v != v or not 0 < v <= most or v != int(v):
        return None
    return int(v)


def _key(sub, file_id, name, thumb=False):
    """where a file is kept. Always under the caller's own `u/<sub>/`; None if any part is not what it should be"""
    if not (isinstance(sub, str) and _SUB.fullmatch(sub)) or not _file_id(file_id):
        return None
    return f"u/{sub}/{file_id}/{THUMB if thumb else _safe_name(name)}"


def _files(v):
    """a note's attachments with only the keys and kinds we know, the first MAX_FILES of them (an id once)"""
    out, seen = [], set()
    for f in v if isinstance(v, list) else []:
        if not isinstance(f, dict):
            continue
        fid, size = _file_id(f.get("id")), _size(f.get("size"), MAX_FILE)
        if not fid or fid in seen or size is None or not isinstance(f.get("name"), str):
            continue
        seen.add(fid)
        item = {"id": fid, "name": _safe_name(f["name"]), "type": _mime(f.get("type")), "size": size}
        w, h = _size(f.get("w"), MAX_SIDE), _size(f.get("h"), MAX_SIDE)
        if w and h:
            item["w"], item["h"] = w, h
        if f.get("thumb") is True:
            item["thumb"] = True
        out.append(item)
        if len(out) == MAX_FILES:
            break
    return out


def _disposition(name, download):
    """the Content-Disposition a file is read with: a picture shows in the browser, anything else is a download"""
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if not download and ext in INLINE:
        return "inline"
    plain = "".join(ch if 32 <= ord(ch) < 127 and ch not in '"\\%' else "_" for ch in name)
    return f"attachment; filename=\"{plain}\"; filename*=UTF-8''{urllib.parse.quote(name, safe='')}"


_S3 = None


def _s3():
    """S3 for signing only (signature v4, this region's own endpoint, the bucket in the host name)"""
    global _S3
    if _S3 is None:
        kw = {"signature_version": "s3v4", "s3": {"addressing_style": "virtual"}}
        try:  # newer SDKs add a checksum to a signed address unless told not to; a browser could not send it
            cfg = Config(request_checksum_calculation="when_required", response_checksum_validation="when_required", **kw)
        except TypeError:
            cfg = Config(**kw)
        _S3 = boto3.client("s3", region_name=REGION, endpoint_url=f"https://s3.{REGION}.amazonaws.com", config=cfg)
    return _S3


def _put_url(key, ctype, size):
    """an address to PUT exactly `size` bytes of `ctype` to: both are signed, so nothing else is accepted there"""
    return _s3().generate_presigned_url("put_object", HttpMethod="PUT", ExpiresIn=UPLOAD_TTL,
                                        Params={"Bucket": FILES_BUCKET, "Key": key, "ContentType": ctype, "ContentLength": size})


def _get_url(key, disposition):
    return _s3().generate_presigned_url("get_object", HttpMethod="GET", ExpiresIn=LINK_TTL,
                                        Params={"Bucket": FILES_BUCKET, "Key": key, "ResponseContentDisposition": disposition})


def files_upload(sub, body):
    files = body.get("files") if isinstance(body, dict) else None
    if not FILES_BUCKET:
        return _json({"error": "files are not set up"}, 503)
    if not isinstance(files, list) or not 1 <= len(files) <= MAX_FILES:
        return _json({"error": f"files must be a list of 1 to {MAX_FILES}"}, 400)
    out = []
    for f in files:
        if not isinstance(f, dict) or not isinstance(f.get("name"), str):
            return _json({"error": "bad file"}, 400)
        name, ctype = _safe_name(f["name"]), _mime(f.get("type"))
        key = _key(sub, f.get("id"), name)
        if not key:
            return _json({"error": "bad file id"}, 400)
        size = _size(f.get("size"), MAX_FILE)
        if size is None:
            return _json({"error": "too large", "max": MAX_FILE}, 413)
        item = {"id": f["id"], "name": name, "type": ctype, "size": size, "url": _put_url(key, ctype, size)}
        if f.get("thumb") is True:
            tsize = _size(f.get("thumbSize"), MAX_THUMB)
            if tsize is None:
                return _json({"error": "thumb too large", "max": MAX_THUMB}, 413)
            item["thumbUrl"] = _put_url(_key(sub, f["id"], name, True), "image/jpeg", tsize)
        out.append(item)
    return _json({"files": out, "expires": UPLOAD_TTL})


def files_links(sub, body):
    files = body.get("files") if isinstance(body, dict) else None
    if not FILES_BUCKET:
        return _json({"error": "files are not set up"}, 503)
    if not isinstance(files, list) or not 1 <= len(files) <= MAX_LINKS:
        return _json({"error": f"files must be a list of 1 to {MAX_LINKS}"}, 400)
    out = []
    for f in files:
        f = f if isinstance(f, dict) else {}
        thumb, download = f.get("thumb") is True, f.get("download") is True
        name = _safe_name(f.get("name"))
        key = _key(sub, f.get("id"), name, thumb) if isinstance(f.get("name"), str) else None
        # one that is not ours to sign gets no address; the others still get theirs
        url = _get_url(key, _disposition(THUMB if thumb else name, download)) if key else None
        out.append({"id": f.get("id") if key else None, "thumb": thumb, "download": download, "url": url})
    return _json({"links": out, "expires": LINK_TTL})


def _keep_chat(pk, sk, item):
    """an older app leaves a view's picture, pin or "tucked away" (EV0-144) out: the stored ones stay. True = something was kept"""
    missing = [k for k in ("picture", "pinned", "tucked") if k not in item]
    if item["deleted"] or not missing:
        return False
    old = TABLE.get_item(Key={"pk": pk, "sk": sk}).get("Item") or {}
    kept = {k: old[k] for k in missing if k in old}
    item.update(kept)
    return bool(kept)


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
    if kind not in KINDS:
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
        if kind not in KINDS or kind in READ_ONLY or not id_ or len(id_) > 200:
            continue
        if kind == "tick":
            accepted += bool(_QUEST.fullmatch(id_)) and _put_tick(pk, id_, _clean_tick(c, now), now)
            continue
        if kind == "day" and not _day(id_):  # a day is known by its date
            continue
        item = _clean(kind, c)
        if kind == "mark" and not item["from"] and not item["deleted"]:  # a mark stands on a day
            continue
        item["updated"] = min(item["updated"], now + 60000)  # no notes from the far future
        kept = kind == "view" and _keep_chat(pk, f"view#{id_}", item)
        if _put_newer(pk, f"{kind}#{id_}", item):
            accepted += 1
            if not kept:  # with what was kept it is news to the sender too
                sent.add((kind, id_, item["updated"]))
    rows = [r for r in (_row(i) for i in _all(pk)) if r and int(r.get("updated", 0)) > since]
    rows = [r for r in rows if (r["kind"], r["id"], int(r["updated"])) not in sent]
    return _json({"now": now, "accepted": accepted, "changes": rows, "kinds": list(KINDS)})


# ---- reminder settings (the emails themselves: api/alerts.py) ----
_TZ = re.compile(r"[A-Za-z][A-Za-z0-9_+\-]*(/[A-Za-z0-9_+\-]+){0,2}")
DEFAULT_TZ = "Australia/Melbourne"
_AWS = {}


def _client(name):
    if name not in _AWS:
        _AWS[name] = boto3.client(name, region_name=REGION)
    return _AWS[name]


def _own_email(username):
    """the account's own address, from the user pool (never from the app)"""
    if not username or not POOL_ID:
        return None
    u = _client("cognito-idp").admin_get_user(UserPoolId=POOL_ID, Username=username)
    attrs = {a["Name"]: a["Value"] for a in u.get("UserAttributes", [])}
    return attrs.get("email") if attrs.get("email_verified", "true") != "false" else None


def _email_state(email):
    """can SES write to it: "verified", "pending" (the confirmation mail is out), "none" or "unknown" """
    if not email:
        return "none"
    a = _client("ses").get_identity_verification_attributes(Identities=[email])["VerificationAttributes"].get(email)
    s = (a or {}).get("VerificationStatus")
    return "verified" if s == "Success" else "pending" if s == "Pending" else "none"


def _settings_row(pk):
    return TABLE.get_item(Key={"pk": pk, "sk": "settings"}).get("Item") or {}


def settings(pk, claims, body=None):
    row = _settings_row(pk)
    if body is not None:
        if not isinstance(body, dict):
            return _json({"error": "bad settings"}, 400)
        changed = False
        if isinstance(body.get("emailAlerts"), bool):
            row["emailAlerts"], changed = body["emailAlerts"], True
        tz = body.get("tz")
        if isinstance(tz, str) and len(tz) <= 64 and _TZ.fullmatch(tz):
            row["tz"], changed = tz, True
        if body.get("lang") in ("en", "zh"):
            row["lang"], changed = body["lang"], True
        if changed:
            item = {k: v for k, v in row.items() if k in ("emailAlerts", "tz", "lang")}
            TABLE.put_item(Item={"pk": pk, "sk": "settings", **item, "updated": int(time.time() * 1000)})
    state = "unknown"
    try:
        email = _own_email(claims.get("username"))
        state = _email_state(email)
        if body and body.get("verify") is True and email and state == "none":
            _client("ses").verify_email_identity(EmailAddress=email)
            state = "pending"
    except Exception as e:  # the switch still works without it
        print("settings: email state", type(e).__name__)
    return _json({"emailAlerts": row.get("emailAlerts", True) is not False, "tz": row.get("tz") or DEFAULT_TZ,
                  "lang": row.get("lang") or "en", "email": state})


# ---- deleting the account ----
def _delete_rows(pk):
    """every row of this account, of any kind; how many there were"""
    n = 0
    kw = {"KeyConditionExpression": Key("pk").eq(pk), "ProjectionExpression": "pk, sk"}
    with TABLE.batch_writer() as batch:
        while True:
            r = TABLE.query(**kw)
            for i in r["Items"]:
                batch.delete_item(Key={"pk": i["pk"], "sk": i["sk"]})
                n += 1
            if "LastEvaluatedKey" not in r:
                break
            kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]
    return n


def _delete_files(sub):
    """every object under the account's own `u/<sub>/`; how many there were"""
    if not FILES_BUCKET or not (isinstance(sub, str) and _SUB.fullmatch(sub)):
        return 0
    s3, n, kw = _client("s3"), 0, {"Bucket": FILES_BUCKET, "Prefix": f"u/{sub}/"}
    while True:
        r = s3.list_objects_v2(**kw)
        keys = [{"Key": o["Key"]} for o in r.get("Contents", []) if o["Key"].startswith(f"u/{sub}/")]
        if keys:
            out = s3.delete_objects(Bucket=FILES_BUCKET, Delete={"Objects": keys, "Quiet": True})
            if out.get("Errors"):
                raise RuntimeError(f"{len(out['Errors'])} files could not be deleted")
            n += len(keys)
        if not r.get("IsTruncated"):
            return n
        kw["ContinuationToken"] = r["NextContinuationToken"]


def delete_account(claims, body):
    if not isinstance(body, dict) or body.get("confirm") != "DELETE":
        return _json({"error": 'send {"confirm": "DELETE"} to delete this account'}, 400)
    sub, username = claims.get("sub"), claims.get("username")
    if not (isinstance(sub, str) and _SUB.fullmatch(sub)) or not username or not POOL_ID:
        return _json({"error": "cannot delete this account"}, 400)
    agents.remove_all(TABLE, sub)
    files = _delete_files(sub)
    rows = _delete_rows(f"user#{sub}") + _delete_rows(f"quests#{sub}")
    cognito = _client("cognito-idp")
    try:
        cognito.admin_delete_user(UserPoolId=POOL_ID, Username=username)
    except cognito.exceptions.UserNotFoundException:
        pass  # gone already: a second call after a partial one
    print("account deleted", {"rows": rows, "files": files})
    return _json({"deleted": True, "rows": rows, "files": files})


def handler(event, context):
    http = event.get("requestContext", {}).get("http", {})
    method, path = http.get("method", "GET"), http.get("path", "/")
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    if method == "OPTIONS":
        return _json({})
    if path == "/health":
        return _json({"ok": True})
    if path == "/mcp":
        raw = event.get("body") or ""
        return agents.mcp(TABLE, method, headers, base64.b64decode(raw) if event.get("isBase64Encoded") else raw.encode())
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
    if path == "/files/upload" and method == "POST":
        return files_upload(claims["sub"], body)
    if path == "/files/links" and method == "POST":
        return files_links(claims["sub"], body)
    if path == "/settings" and method in ("GET", "POST"):
        return settings(pk, claims, body if method == "POST" else None)
    if path in ("/agents", "/agents/remove", "/quests/undo") and method in (("GET", "POST") if path == "/agents" else ("POST",)):
        do = agents.keys if method == "GET" else {"/agents": agents.make_key, "/agents/remove": agents.remove_key, "/quests/undo": agents.undo}[path]
        status, out = do(TABLE, claims["sub"]) if method == "GET" else do(TABLE, claims["sub"], body)
        return _json(out, status)
    if path == "/account/delete" and method == "POST":
        try:
            return delete_account(claims, body)
        except Exception as e:  # nothing half-said: the app shows "try again", and a second call picks up where this stopped
            print("account delete failed", type(e).__name__, e)
            return _json({"error": "could not delete the account, try again"}, 500)
    # AI hooks: the app calls these and falls back to local titles when they return null.
    # To turn on: call Claude Haiku here with a personal Anthropic key from SSM (none exists yet).
    if path == "/ai/titles" and method == "POST":
        return _json({"titles": [None for _ in body.get("sessions", [])], "ai": False})
    if path == "/ai/summary" and method == "POST":
        return _json({"summary": None, "ai": False})
    return _json({"error": f"no route {method} {path}"}, 404)
