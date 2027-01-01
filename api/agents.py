"""Agents (EV0-150): the keys a user makes for them, and /mcp, where an agent with a key works on that user's quest books.

A key gives the quest books (api/quests.py) and nothing else: not /sync, not notes, files or settings; and no tool can tick
or untick. Only its SHA-256 is kept, so a key cannot be read back from here. It comes only in the Authorization header; it
is never logged and never part of an answer but the one that made it.

Rows (table `orbit`):
  pk="agentkey#<sha256>"  sk="key"                 sub, id: whose key it is
  pk="user#<sub>"         sk="agentkey#<id>"       name, hash, made, used, m + c (calls in the minute m), d + dc (on the day d)
Both must be there, so a key that is removed (or whose account is deleted) stops at once.

MCP over HTTP, one JSON answer to one POST, nothing kept between two: 2026-07-28 (every request says its version itself) and,
for older clients, the versions that begin with `initialize`."""
import base64
import hashlib
import hmac
import json
import re
import secrets
import time

import quests

MAX_KEYS, MAX_NAME = 10, 60
PER_MINUTE, PER_DAY = 60, 2000
MAX_REQUEST = 1_500_000  # bytes
_KEY = re.compile(r"orbit_[A-Za-z0-9_-]{43}")
_ID = re.compile(r"[0-9a-f]{12}")

MODERN = ("2026-07-28",)
LEGACY = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
META = "io.modelcontextprotocol/"
SERVER = {"name": "orbit-quests", "title": "Orbit quest books", "version": "1.0.0"}
INSTRUCTIONS = """Orbit's quest books. A book is one big map of small quests: round pictures joined by lines, each with a few steps the user ticks themselves. A quest is ready once every quest it needs is done.

To write a book: list_icons, then save_book with areas and quests. Around 50 quests fit well in one call; for a longer book write the areas and the first ones, then add one area after another with save_book and only_area. A quest may need only quests that are in the book already or in the same call.
- Name: 1 to 4 words (the map shows it when pointed at). Text: one or two plain sentences. Steps: 1 to 4 things to do, each with an icon.
- Size "big" for a few milestones, "small" for most, "tiny" for the little exercises under a small one.
- needs: the 1 to 3 quests that come right before. Keep lines short; for a collection that needs far away quests use hidden_lines.
- Leave x and y out: Orbit lays the quests out, and what stands somewhere stays there. Give them (grid units, a small quest is 0.64 wide, 1.2 to 1.5 apart looks good, y grows downwards) only to draw a map of your own.

To change a book: read_book, then change_quests with only what differs. Keep the ids: the user's progress hangs on them. You can see what is done, but only the user can tick. Every change can be undone, by undo_last_change or by the user in the app."""


# ---- keys ----
def _hash(key):
    return hashlib.sha256(key.encode()).hexdigest()


def _rows(t, sub):
    return [quests._row(i) for i in quests._query(t, f"user#{sub}", "agentkey#", ConsistentRead=True)]


def _shown(i, d):
    return {"id": i, "name": d["name"], "made": d["made"], "used": d.get("used")}


def keys(t, sub):
    return 200, {"agents": sorted((_shown(i, d) for i, d in _rows(t, sub)), key=lambda a: a["made"])}


def make_key(t, sub, body):
    name = body.get("name") if isinstance(body, dict) else None
    name = "".join(ch for ch in name if ch.isprintable()).strip()[:MAX_NAME] if isinstance(name, str) else ""
    if not name:
        return 400, {"error": "a key needs a name"}
    if len(_rows(t, sub)) >= MAX_KEYS:
        return 409, {"error": "too many keys", "max": MAX_KEYS}
    key, i, now = "orbit_" + secrets.token_urlsafe(32), secrets.token_hex(6), int(time.time() * 1000)
    row = {"name": name, "hash": _hash(key), "made": now}
    t.put_item(Item={"pk": f"user#{sub}", "sk": f"agentkey#{i}", **row})
    t.put_item(Item={"pk": f"agentkey#{row['hash']}", "sk": "key", "sub": sub, "id": i})
    return 200, {"key": key, "agent": _shown(i, row)}


def remove_key(t, sub, body):
    i = body.get("id") if isinstance(body, dict) else None
    if not isinstance(i, str) or not _ID.fullmatch(i):
        return 400, {"error": "bad id"}
    _remove(t, sub, i, t.get_item(Key={"pk": f"user#{sub}", "sk": f"agentkey#{i}"}, ConsistentRead=True).get("Item"))
    return 200, {"removed": True}


def _remove(t, sub, i, row):
    t.delete_item(Key={"pk": f"user#{sub}", "sk": f"agentkey#{i}"})  # this alone stops it
    if row:
        t.delete_item(Key={"pk": f"agentkey#{row['hash']}", "sk": "key"})


def remove_all(t, sub):
    """the account is deleted: no key of it works any more"""
    for i, d in _rows(t, sub):
        _remove(t, sub, i, d)


def _owner(t, auth):
    """whose key it is: (sub, id, name), or None"""
    key = auth[7:].strip() if auth[:7].lower() == "bearer " else ""
    if not _KEY.fullmatch(key):
        return None
    h = _hash(key)
    look = t.get_item(Key={"pk": f"agentkey#{h}", "sk": "key"}, ConsistentRead=True).get("Item")
    if not look:
        return None
    own = t.get_item(Key={"pk": f"user#{look['sub']}", "sk": f"agentkey#{look['id']}"}, ConsistentRead=True).get("Item")
    return (look["sub"], look["id"], own["name"]) if own and hmac.compare_digest(own["hash"], h) else None


def _count(t, sub, i):
    """one more call with this key. None = go on; seconds = too many, wait so long; False = the key has just been removed"""
    now = int(time.time())
    m, d, key = now // 60, now // 86400, {"pk": f"user#{sub}", "sk": f"agentkey#{i}"}
    for _ in range(4):
        row = t.get_item(Key=key, ConsistentRead=True).get("Item")
        if not row:
            return False
        c = int(row.get("c", 0)) if row.get("m") == m else 0
        dc = int(row.get("dc", 0)) if row.get("d") == d else 0
        if dc >= PER_DAY:
            return 86400 - now % 86400
        if c >= PER_MINUTE:
            return 60 - now % 60
        try:  # only if no other call has counted meanwhile
            t.update_item(Key=key, UpdateExpression="SET used = :u, m = :m, c = :c, d = :d, dc = :dc, tally = :t",
                          ConditionExpression="attribute_exists(pk) AND (tally = :was OR attribute_not_exists(tally))",
                          ExpressionAttributeValues={":u": now * 1000, ":m": m, ":c": c + 1, ":d": d, ":dc": dc + 1, ":t": int(row.get("tally", 0)) + 1, ":was": int(row.get("tally", 0))})
            return None
        except t.meta.client.exceptions.ConditionalCheckFailedException:
            continue
    return 1


# ---- the tools ----
_S, _N = {"type": "string"}, {"type": "number"}
_BOOK = {"type": "string", "description": "The book's id, 1 to 40 of a-z, 0-9 and -"}
_AT = "Grid units; leave x and y out to let Orbit place it"


def _obj(props, need=(), **more):
    return {"type": "object", "properties": props, "required": list(need), "additionalProperties": False, **more}


_AREA = _obj({
    "id": {"type": "string", "description": "1 to 40 of a-z, 0-9 and -"}, "name": {"type": "string", "description": "Shown on the map, 1 to 3 words"},
    "color": {"type": "string", "enum": list(quests.COLORS)},
    "pattern": {"type": "string", "enum": ["line", "fan", "grid", "lattice"], "description": "How Orbit lays out a new area: line = a path from left to right, fan = one on top and its branches below, grid = rows, lattice = a dense collection. Left out: what suits"},
    "label": {**_obj({"x": _N, "y": _N}, ["x", "y"]), "description": "Where the area's name stands. Left out: beside its quests"}}, ["id"])
_STEP = {"anyOf": [{"type": "string"}, _obj({"text": {"type": "string", "description": "One thing to do, at most 200 characters"}, "icon": {"type": "string", "description": "From list_icons; pencil if left out"},
                                            "id": {"type": "string", "description": "As read_book says it; keeps the tick when the words change"}}, ["text"])]}


def _quest(need):
    return _obj({
        "id": {"type": "string", "description": "1 to 40 of a-z, 0-9 and -. Never reuse one for something else: progress hangs on it"},
        "name": {"type": "string", "description": "1 to 4 words, at most 80 characters"}, "area": {"type": "string", "description": "An area's id"},
        "icon": {"type": "string", "description": "From list_icons"}, "size": {"type": "string", "enum": list(quests.SIZES), "description": "big = a milestone, small = usual, tiny = a little exercise"},
        "shape": {"type": ["string", "null"], "enum": [*quests.SHAPES, None], "description": "Big quests only; left out: what suits the icon"},
        "color": {"type": ["string", "null"], "enum": [*quests.COLORS, None], "description": "Only to differ from its area"},
        "needs": {"type": "array", "items": _S, "maxItems": quests.MAX_NEEDS, "description": "Ids of the quests that must be done before this one is ready"},
        "steps": {"type": "array", "items": _STEP, "maxItems": quests.MAX_STEPS}, "text": {"type": "string", "description": "What it is about, one or two sentences"},
        "hidden_lines": {"type": "boolean", "description": "Its lines show only while it is pointed at (for collections)"}, "x": {**_N, "description": _AT}, "y": {**_N, "description": _AT}}, need)


def _tool(f, title, words, schema, read=False):
    return {"name": f.__name__, "title": title, "description": words, "inputSchema": schema,
            "annotations": {"title": title, "readOnlyHint": read, "destructiveHint": False, "idempotentHint": read or f is quests.save_book, "openWorldHint": False}}


TOOLS = [
    _tool(quests.list_books, "List the quest books", "The user's quest books: id, name, how many quests, how many are done, and the last change that can be undone.", _obj({}), True),
    _tool(quests.read_book, "Read a quest book", "One book with its areas, quests, places and the user's progress (done / ready / later, and which steps are done). Progress can only be read.",
          _obj({"book": _BOOK, "area": {"type": "string", "description": "Only the quests of this area"}, "brief": {"type": "boolean", "description": "Without texts, steps and icons"}}, ["book"]), True),
    _tool(quests.save_book, "Write a quest book",
          f"Writes a whole book, or replaces one that is there (or, with only_area, the quests of one area). Quests that are no longer in it are taken out; one with progress is put aside, not erased. Quests that stay keep their place and their ticks by id. All or nothing: if something is wrong nothing is saved and every problem is named. At most {quests.MAX_QUESTS} quests, {quests.MAX_AREAS} areas, {quests.MAX_BOOKS} books. To change a few quests use change_quests.",
          _obj({"book": _BOOK, "name": {"type": "string", "description": "The book's name. Needed for a new book"}, "icon": {"type": "string", "description": "The book's picture, from list_icons"},
                "areas": {"type": "array", "items": _AREA, "description": "Needed for a new book, each with id, name and color. With only_area: areas to add or change"},
                "quests": {"type": "array", "items": _quest(["id", "name"]), "description": "In the order of learning. Each needs an area, except with only_area"}, "only_area": {"type": "string", "description": "Write only this area's quests; all others stay as they are"}}, ["book", "quests"])),
    _tool(quests.change_quests, "Change a quest book",
          "Changes part of a book in one step: add quests, edit some (only the fields you send change; x and y move one), put some aside, bring back what was put aside, and add, change or remove areas. All or nothing. Steps keep their ticks by id or by their words.",
          _obj({"book": _BOOK, "name": _S, "icon": _S, "areas": {"type": "array", "items": _AREA, "description": "Areas to add, or to change"}, "remove_areas": {"type": "array", "items": _S, "description": "Areas that have no quests any more"},
                "add": {"type": "array", "items": _quest(["id", "name", "area"])}, "edit": {"type": "array", "items": _quest(["id"])},
                "put_aside": {"type": "array", "items": _S, "description": "Ids of quests to take out. Others stop needing them"}, "bring_back": {"type": "array", "items": _S, "description": "Ids of quests that were put aside"}}, ["book"])),
    _tool(quests.remove_book, "Put a book away", "Takes a whole book out of the user's list. Their progress is kept, and it can be undone.", _obj({"book": _BOOK}, ["book"])),
    _tool(quests.undo_last_change, "Undo the last change", "Puts a book back as it was before the last change an agent made. Again: the one before it. Ticks stay as they are.", _obj({"book": _BOOK}, ["book"])),
    _tool(quests.list_icons, "List the icons", "Every icon a quest, a step or a book can have, with what it shows.", _obj({}), True),
]
_DO = {x["name"]: getattr(quests, x["name"]) for x in TOOLS}


# ---- MCP ----
class _Wrong(Exception):
    def __init__(self, code, words, status=400, data=None):
        super().__init__(words)
        self.code, self.words, self.status, self.data = code, words, status, data


def _answer(status, obj=None, **headers):
    return {"statusCode": status, "headers": {"content-type": "application/json", "cache-control": "no-store", **{k.replace("_", "-"): v for k, v in headers.items()}},
            "body": "" if obj is None else json.dumps(obj, ensure_ascii=False, separators=(",", ":"))}


def _error(i, code, words, data=None):
    return {"jsonrpc": "2.0", "id": i, "error": {"code": code, "message": words, **({"data": data} if data else {})}}


def mcp(t, method, headers, raw):
    """POST /mcp. `raw` = the body as bytes"""
    origin, host = headers.get("origin"), headers.get("host", "")
    if origin is not None and origin != f"https://{host}":  # a web page in somebody's browser is no agent
        return _answer(403, _error(None, -32600, "Requests from web pages are not accepted."))
    who = _owner(t, headers.get("authorization", ""))
    if not who:
        return _answer(401, _error(None, -32001, "This needs a key: the header Authorization: Bearer <key>. The user makes one in Orbit, Settings > Agents."), www_authenticate="Bearer")
    if method != "POST":
        return _answer(405, _error(None, -32600, "Only POST."), allow="POST")
    wait = _count(t, who[0], who[1])
    if wait is False:
        return _answer(401, _error(None, -32001, "This key was removed."), www_authenticate="Bearer")
    if wait:
        return _answer(429, _error(None, -32002, f"Too many calls with this key ({PER_MINUTE} a minute, {PER_DAY} a day). Wait {wait} seconds."), retry_after=str(wait))
    if len(raw) > MAX_REQUEST:
        return _answer(413, _error(None, -32600, f"The request has {len(raw)} bytes, at most {MAX_REQUEST}. Write the book area by area (only_area)."))
    try:
        msg = json.loads(raw.decode("utf-8"))
    except (ValueError, RecursionError):
        return _answer(400, _error(None, -32700, "This is not JSON."))
    if isinstance(msg, list):  # only the versions of 2024-11-05 and 2025-03-26 send several at once
        if headers.get("mcp-protocol-version", "2025-03-26") not in ("2025-03-26", "2024-11-05") or not 1 <= len(msg) <= 10:
            return _answer(400, _error(None, -32600, "One message at a time."))
        out = [r for r in (_one(t, who, {}, m)[1] for m in msg) if r is not None]
        return _answer(200, out) if out else _answer(202)
    status, out = _one(t, who, headers, msg)
    return _answer(status, out)


def _one(t, who, headers, msg):
    i = msg.get("id") if isinstance(msg, dict) else None
    i = i if isinstance(i, (str, int)) and not isinstance(i, bool) else None
    try:
        if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str):
            if isinstance(msg, dict) and msg.get("jsonrpc") == "2.0" and ("result" in msg or "error" in msg):
                return 202, None  # an answer: nothing was asked
            raise _Wrong(-32600, "This is not a JSON-RPC 2.0 request.")
        params = msg.get("params", {})
        if not isinstance(params, dict):
            raise _Wrong(-32602, "params must be an object.")
        modern = _version(headers, msg["method"], params)
        if "id" not in msg:
            return 202, None  # a notification
        if i is None:
            raise _Wrong(-32600, "id must be a string or a whole number.")
        return 200, {"jsonrpc": "2.0", "id": i, "result": _result(t, who, msg["method"], params, modern)}
    except _Wrong as e:
        return e.status if headers else 200, _error(i, e.code, e.words, e.data)


def _version(headers, method, params):
    """is it a request of 2026-07-28 (its `_meta` says so)? Its headers must say the same as the message itself"""
    meta, said = params.get("_meta") if isinstance(params.get("_meta"), dict) else {}, headers.get("mcp-protocol-version")
    v = meta.get(META + "protocolVersion")
    if v is None:
        if said in MODERN:
            raise _Wrong(-32602, f"params._meta must have {META}protocolVersion.")
        if said is not None and said not in LEGACY and method != "initialize":
            raise _Wrong(-32022, f"The version {said[:20]} is not known here.", data={"supported": [*MODERN, *LEGACY], "requested": said[:20]})
        return False
    if not isinstance(v, str) or v not in MODERN:
        raise _Wrong(-32022, "This version is not known here.", data={"supported": list(MODERN), "requested": str(v)[:20]})
    if not isinstance(meta.get(META + "clientCapabilities"), dict):
        raise _Wrong(-32602, f"params._meta must have {META}clientCapabilities.")
    name = headers.get("mcp-name")
    if name and name.startswith("=?base64?") and name.endswith("?="):
        try:
            name = base64.b64decode(name[9:-2], validate=True).decode()
        except ValueError:
            name = None
    for head, is_, must in (("MCP-Protocol-Version", said, v), ("Mcp-Method", headers.get("mcp-method"), method), *((("Mcp-Name", name, params.get("name")),) if method == "tools/call" else ())):
        if is_ != must:
            raise _Wrong(-32020, f"The header {head} must say the same as the message.")
    return True


def _result(t, who, method, params, modern):
    full = {"resultType": "complete"} if modern else {}
    if method == "server/discover" and modern:
        return {**full, "supportedVersions": list(MODERN), "capabilities": {"tools": {}}, "_meta": {META + "serverInfo": SERVER}, "instructions": INSTRUCTIONS, "ttlMs": 3_600_000, "cacheScope": "public"}
    if method == "initialize" and not modern:
        v = params.get("protocolVersion")
        return {"protocolVersion": v if v in LEGACY else LEGACY[0], "capabilities": {"tools": {}}, "serverInfo": SERVER, "instructions": INSTRUCTIONS}
    if method == "ping" and not modern:
        return {}
    if method == "tools/list":
        return {**full, "tools": TOOLS, **({"ttlMs": 3_600_000, "cacheScope": "public"} if modern else {})}
    if method == "tools/call":
        do, args = _DO.get(params.get("name") if isinstance(params.get("name"), str) else ""), params.get("arguments")
        if not do:
            raise _Wrong(-32602, f"There is no such tool. There are: {', '.join(_DO)}.")
        if args is not None and not isinstance(args, dict):
            raise _Wrong(-32602, "arguments must be an object.")
        try:
            out, bad = json.dumps(do(t, who[0], who[2], args or {}), ensure_ascii=False, separators=(",", ":")), False
        except quests.Bad as e:
            out, bad = str(e), True
        except Exception as e:  # its words may hold what was sent: only the kind is logged
            print("mcp", params["name"], type(e).__name__)
            out, bad = "Something went wrong here; it may not be saved. Read the book, then try again.", True
        return {**full, "content": [{"type": "text", "text": out}], "isError": bad}
    raise _Wrong(-32601, f"There is no method {method[:60]} here.", 404)


def undo(t, sub, body):
    """the user takes back what an agent did last (POST /quests/undo {book, change})"""
    body = body if isinstance(body, dict) else {}
    if not isinstance(body.get("book"), str) or not isinstance(body.get("change"), str):
        return 400, {"error": "say which book and which change"}
    try:
        return 200, quests.undo_last_change(t, sub, "", body, body["change"])
    except quests.Bad as e:
        return 409, {"error": str(e)}
