"""Quest books: what an agent may do with them (EV0-150). api/agents.py brings its calls here; every function takes the
user's own id first and touches nothing but that user's books.

Rows (table `orbit`), pk="user#<sub>", read by the app through /sync:
  sk="book#<book>"          name, icon, areas [{id, name, color, x?, y?, pattern?}], rev (counts the changes), made, aside (true
                            only: put away), change {id, by, at, did, n}: the last change that can be undone, updated, deleted
  sk="quest#<book>.<id>"    name, area, icon, size, shape?, color?, x, y, needs [ids], steps [{id, text, icon?}], text,
                            hidden (true only), n (its place in the book), aside (true only: taken out, but something was
                            done in it), updated, deleted
  sk="tick#<book>.<id>"     what the user did. Read here, for the agent to see; NEVER written here
and apart from them, so that /sync does not read it, pk="quests#<sub>":
  sk="log#<book>#<change>#<part>"   what a change replaced (JSON, zlib, base64), for undoing it; the newest KEEP of a book"""
import base64
import difflib
import hashlib
import json
import re
import secrets
import time
import zlib
from decimal import Decimal

import quest_map

MAX_BOOKS, MAX_QUESTS, MAX_AREAS, MAX_STEPS, MAX_NEEDS = 10, 500, 40, 12, 12
MAX_NAME, MAX_TEXT, MAX_STEP = 80, 2000, 200
MAX_WORDS = 800_000  # characters of all of a user's books: a browser keeps them next to the notes
MAX_ROWS = 3000  # of one book, with what was taken out of it
KEEP = 30
PART = 300_000
COLORS = ("blue", "mint", "violet", "amber", "coral")
SIZES = ("tiny", "small", "big")
SHAPES = ("circle", "square", "pentagon", "hexagon", "gear")
# the drawings of src/ui/quests/drawings.ts, in a few words
ICONS = {
    "flag": "a green flag: a beginning", "book": "a book: read, learn a word", "up": "a green candle: a rising day", "down": "a red candle: a falling day",
    "doji": "a thin candle: undecided", "chart": "candles: a price chart", "bars": "rising bars: volume, numbers", "wave": "two crossing lines: a trend, averages",
    "peak": "a mountain with a flag: a high, a stage reached", "compass": "a compass: find the direction", "target": "a target with an arrow: hit the point", "shield": "a shield: protect, a stop",
    "scale": "scales: weigh two things", "coin": "coins: money, size", "pick": "a pickaxe: practise, hard work", "scroll": "a scroll: rules, a written plan",
    "days": "a calendar: days, a routine", "gearw": "a gear wheel: set up, a system", "gem": "a gem: rare, excellent", "lens": "a magnifier: search, look closely",
    "drop": "a drop of water: dries up, patience", "rocket": "a rocket: take off, a breakout", "bell": "a bell: an alert", "pencil": "a pencil: write, draw",
    "cup": "a cup with a handle", "dbl": "a W: a double bottom", "flat": "a flat box with an exit: a flat base", "vcp": "waves that get smaller", "pole": "a flag on a pole: a flag pattern",
    "heart": "a heart: the mind, feelings", "glass": "an hourglass: wait, time", "trophy": "a trophy: a big win, the end", "crown": "a crown: mastery",
    "mark": "a chart with an arrow: mark a spot on it", "fail": "a broken line with a cross: what went wrong", "video": "a screen: watch", "calc": "a calculator: work it out",
}
_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
QUEST_KEYS = {"id", "name", "area", "icon", "size", "shape", "color", "needs", "steps", "text", "hidden_lines", "x", "y"}


class Bad(Exception):
    """what the agent did wrong, in words that help it"""


# ---- rows ----
def _user(sub):
    return f"user#{sub}"


def _query(t, pk, start, **kw):
    out, more = [], {"KeyConditionExpression": "pk = :p AND begins_with(sk, :s)", "ExpressionAttributeValues": {":p": pk, ":s": start}, **kw}
    while True:
        r = t.query(**more)
        out += r["Items"]
        if "LastEvaluatedKey" not in r:
            return out
        more["ExclusiveStartKey"] = r["LastEvaluatedKey"]


def _plain(v):
    """DynamoDB's numbers as Python's own"""
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    return [_plain(x) for x in v] if isinstance(v, (list, tuple)) else v


def _stored(v):
    if isinstance(v, float):
        return Decimal(str(round(v, 3)))
    if isinstance(v, dict):
        return {k: _stored(x) for k, x in v.items()}
    return [_stored(x) for x in v] if isinstance(v, list) else v


def _row(i):
    """a row's id and its words"""
    d = _plain(i)
    d.pop("pk")
    return d.pop("sk").partition("#")[2], d


def _load(t, sub, book):
    """one book as it is: its row (None = there is none), every quest row, and what was done"""
    r = t.get_item(Key={"pk": _user(sub), "sk": f"book#{book}"}, ConsistentRead=True).get("Item")
    row = _row(r)[1] if r else None
    quests = {k.partition(".")[2]: d for k, d in (_row(i) for i in _query(t, _user(sub), f"quest#{book}.", ConsistentRead=True))}
    return row, quests, _ticks(t, sub, book)


def _ticks(t, sub, book=""):
    """{quest: {done, steps}} with only what is done now"""
    out = {}
    for i in _query(t, _user(sub), f"tick#{book}." if book else "tick#"):
        k, d = _row(i)
        done, steps = (d.get("done") or 0) > 0, {s for s, at in (d.get("steps") or {}).items() if at > 0}
        if done or steps:
            out[k.partition(".")[2] if book else k] = {"done": done, "steps": steps}
    return out


def _there(quests):
    return {k: q for k, q in quests.items() if not q.get("deleted") and not q.get("aside")}


def _states(quests, ticks):
    done = {k for k in quests if ticks.get(k, {}).get("done")}
    return {k: "done" if k in done else "ready" if all(n in done or n not in quests for n in q["needs"]) else "later" for k, q in quests.items()}


# ---- reading what an agent sends ----
class _Say:
    """collects what is wrong, so that one answer names all of it"""

    def __init__(self):
        self.all = []

    def __call__(self, words):
        self.all.append(words)

    def like(self, word, known):
        """looked up only for what will be read"""
        return _like(word, known) if len(self.all) < 15 else ""

    def done(self):
        if self.all:
            more = len(self.all) - 15
            raise Bad("Nothing was saved. " + " ".join(f"({i + 1}) {w}" for i, w in enumerate(self.all[:15])) + (f" ... and {more} more." if more > 0 else ""))


def _like(word, known):
    near = difflib.get_close_matches(str(word), list(known), 3, 0.5)
    return f" Did you mean {' or '.join(near)}?" if near else ""


def _words(say, v, where, most, empty=False):
    if v is None and empty:
        return ""
    if not isinstance(v, str) or (not v.strip() and not empty):
        say(f"{where} must be {'text' if empty else 'a text that is not empty'}.")
        return ""
    v = "".join(ch for ch in v.strip() if ch == "\n" or ch >= " " and ch != "\x7f" and not "\ud800" <= ch <= "\udfff")
    if len(v) > most:
        say(f"{where} has {len(v)} characters, at most {most}.")
    return v


def _id(say, v, where):
    if isinstance(v, str) and _ID.fullmatch(v):
        return v
    say(f"{where}: the id {json.dumps(v)[:60]} must be 1 to 40 of a-z, 0-9 and -, for example \"cup-with-handle\".")
    return None


def _icon(say, v, where):
    if isinstance(v, str) and v in ICONS:
        return v
    say(f"{where}: there is no icon {json.dumps(v)[:40]}.{say.like(v, ICONS)} list_icons names them all.")
    return "book"


def _one_of(say, v, where, name, known):
    if isinstance(v, str) and v in known:
        return v
    say(f"{where}: {name} must be one of {', '.join(known)}, not {json.dumps(v)[:40]}.")
    return known[0]


def _keys(say, d, known, where):
    for k in d:
        if k not in known:
            say(f"{where}: unknown field \"{str(k)[:40]}\".{say.like(k, known)}")


def _spot(say, d, where):
    x, y = d.get("x"), d.get("y")
    if x is None and y is None:
        return None
    if not all(isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) <= 500 for v in (x, y)):
        say(f"{where}: x and y are both numbers from -500 to 500, or both left out.")
        return None
    return round(float(x), 2), round(float(y), 2)


def _area(say, a, old):
    """an area as it is kept; `old` = as it is now, for what is left out"""
    if not isinstance(a, dict):
        say("Each area must be an object {id, name, color}.")
        return None
    i = _id(say, a.get("id"), "An area")
    where = f'Area "{i}"'
    _keys(say, a, {"id", "name", "color", "pattern", "label"}, where)
    out = dict(old or {}, id=i)
    if "name" in a or not old:
        out["name"] = _words(say, a.get("name"), f"{where}: name", MAX_NAME)
    if "color" in a or not old:
        out["color"] = _one_of(say, a.get("color"), where, "color", COLORS)
    if a.get("pattern") is not None:
        out["pattern"] = _one_of(say, a["pattern"], where, "pattern", quest_map.PATTERNS)
    if "label" in a:
        out.pop("x", None), out.pop("y", None)
        if a["label"] is not None:
            at = _spot(say, a["label"] if isinstance(a["label"], dict) else {"x": "?"}, f"{where}: label")
            if at:
                out["x"], out["y"] = at
    return out


def _steps(say, v, old, where):
    """steps keep their ids, and so their ticks: by the id that was sent, by the same words, or by nearly the same"""
    if not isinstance(v, list) or len(v) > MAX_STEPS:
        say(f"{where}: steps must be a list of at most {MAX_STEPS}.")
        return []
    got = []
    for i, s in enumerate(v):
        s = {"text": s} if isinstance(s, str) else s
        if not isinstance(s, dict):
            say(f"{where}: step {i + 1} must be a text or {{text, icon}}.")
            continue
        _keys(say, s, {"id", "text", "icon", "done"}, f"{where}, step {i + 1}")
        one = {"id": s.get("id"), "text": _words(say, s.get("text"), f"{where}, step {i + 1}: text", MAX_STEP)}
        if s.get("icon") is not None:
            one["icon"] = _icon(say, s["icon"], f"{where}, step {i + 1}")
        got.append(one)
    left = {s["id"]: s["text"] for s in old}
    for s in got:
        s["id"] = s["id"] if isinstance(s["id"], str) and left.pop(s["id"], None) is not None else None
    for s in got:
        same = next((k for k, text in left.items() if text == s["text"]), None) if not s["id"] else None
        if same:
            left.pop(same)
            s["id"] = same
    for s in got:
        near = max(((difflib.SequenceMatcher(None, text, s["text"]).ratio(), k) for k, text in left.items()), default=(0, "")) if not s["id"] else (0, "")
        if near[0] >= 0.6:
            left.pop(near[1])
            s["id"] = near[1]
    used, before = {s["id"] for s in got}, {o["id"] for o in old}
    for s in got:
        if not s["id"]:  # from the words: a step taken out and written again finds its tick
            base = "s" + hashlib.sha256(s["text"].encode()).hexdigest()[:7]
            s["id"] = next(k for k in [base, *(f"{base}-{n}" for n in range(2, 40))] if k not in used and k not in before)
            used.add(s["id"])
    return got


def _quest(say, q, old, where, areas):
    """a quest as it is kept; `old` = as it is now. What is left out stays as it is (a new one gets what is usual)"""
    _keys(say, q, QUEST_KEYS, where)
    out = {k: v for k, v in (old or {}).items() if k not in ("updated", "deleted", "aside")}
    for k, usual in (("area", None), ("icon", "book"), ("size", "small"), ("needs", []), ("steps", []), ("text", "")):
        out.setdefault(k, usual)
    if "name" in q or not old:
        out["name"] = _words(say, q.get("name"), f"{where}: name", MAX_NAME)
    if "area" in q or not old:
        out["area"] = q.get("area")
        if out["area"] not in areas:
            say(f"{where}: there is no area {json.dumps(out['area'])[:60]}.{say.like(out['area'], areas)} Name it in areas.")
    if q.get("icon") is not None:
        out["icon"] = _icon(say, q["icon"], where)
    if q.get("size") is not None:
        out["size"] = _one_of(say, q["size"], where, "size", SIZES)
    for k, known in (("shape", SHAPES), ("color", COLORS)):
        if k in q:
            out.pop(k, None)
            if q[k] is not None:
                out[k] = _one_of(say, q[k], where, k, known)
    if "text" in q:
        out["text"] = _words(say, q["text"], f"{where}: text", MAX_TEXT, True)
    if "hidden_lines" in q:
        out.pop("hidden", None)
        if q["hidden_lines"] is True:
            out["hidden"] = True
    if "needs" in q:
        v = q["needs"] if q["needs"] is not None else []
        if not isinstance(v, list) or not all(isinstance(k, str) for k in v) or len(v) > MAX_NEEDS:
            say(f"{where}: needs must be a list of at most {MAX_NEEDS} quest ids.")
            v = []
        out["needs"] = list(dict.fromkeys(v))
    if "steps" in q:
        out["steps"] = _steps(say, q["steps"] if q["steps"] is not None else [], (old or {}).get("steps", []), where)
    at = _spot(say, q, where)
    if at:
        out["x"], out["y"] = at
    return out


def _whole(say, areas, quests):
    """what only the whole book can tell: needs that exist, no circles"""
    if len(quests) > MAX_QUESTS:
        say(f"The book would have {len(quests)} quests, at most {MAX_QUESTS}. Write a second book.")
    if len(areas) > MAX_AREAS:
        say(f"The book would have {len(areas)} areas, at most {MAX_AREAS}.")
    for i, q in quests.items():
        for k in q["needs"]:
            if k == i:
                say(f'Quest "{i}" needs itself.')
            elif k not in quests:
                say(f'Quest "{i}" needs "{k[:60]}", which is not in the book.{say.like(k, quests)}')
    state = {}  # 1 = on the way down, 2 = no circle through it
    for top in quests:
        way = [(top, iter(quests[top]["needs"]))] if top not in state else []
        if way:
            state[top] = 1
        while way:
            k = next(way[-1][1], None)
            if k is None:
                state[way.pop()[0]] = 2
            elif k in quests and k != way[-1][0]:
                if state.get(k) == 1:
                    ids = [w[0] for w in way]
                    return say(f"These quests need each other in a circle, so none could ever be ready: {' needs '.join(ids[ids.index(k):] + [k])}. Take one need out.")
                if k not in state:
                    state[k] = 1
                    way.append((k, iter(quests[k]["needs"])))


def _lay(say, areas, quests):
    for q in quests.values():  # nobody's place may be on another's: say so before anything is laid around them
        if q.get("x") is None:
            q.pop("x", None), q.pop("y", None)
    there = [dict(q, id=i) for i, q in quests.items() if "x" in q]
    for a, b, d, need in quest_map.overlaps(there)[:8]:
        say(f'"{a["id"]}" ({a["x"]}, {a["y"]}) and "{b["id"]}" ({b["x"]}, {b["y"]}) stand on each other: {d:.2f} apart, they need {need:.2f}. Give one another x and y, or leave x and y out of a new quest.')
    say.done()
    every = [dict(q, id=i) for i, q in quests.items()]
    quest_map.lay(areas, every)
    for q in every:
        quests[q["id"]]["x"], quests[q["id"]]["y"] = q["x"], q["y"]


# ---- writing ----
def _now(*rows):
    return max([int(time.time() * 1000), *(int(r.get("updated") or 0) + 1 for r in rows if r)])


def _same(a, b):
    skip = ("updated", "rev", "change")
    return a is not None and {k: v for k, v in a.items() if k not in skip and v is not False} == {k: v for k, v in b.items() if k not in skip and v is not False}


def _commit(t, sub, book, by, did, old, row, before, after):
    """the quests that differ and the book's row, with what was there kept for undoing. None = nothing differs"""
    diff = {k: q for k, q in after.items() if not _same(before.get(k), q)}
    if not diff and _same(old, row):
        return None
    if len({**before, **after}) > MAX_ROWS:
        raise Bad(f"Too many quests were ever taken out of \"{book}\". Start a new book with another id.")
    now = _now(old, *before.values())
    change = {"id": f"{now:013d}-{secrets.token_hex(3)}", "by": by, "at": now, "did": did, "n": len(diff)}
    was = {"book": old, "quests": {k: before.get(k) for k in diff}}
    _log(t, sub, book, change["id"], was)
    _put_book(t, sub, book, old, {**row, "change": change}, now)
    _put_quests(t, sub, book, diff, now)
    _prune(t, sub, book)
    return change


def _put_book(t, sub, book, old, row, now):
    """only if nobody has changed the book since it was read"""
    rev = int((old or {}).get("rev") or 0)
    item = _stored({**{k: v for k, v in row.items() if v is not None}, "pk": _user(sub), "sk": f"book#{book}", "rev": rev + 1, "updated": now, "deleted": bool(row.get("deleted"))})
    try:
        if old is None:
            t.put_item(Item=item, ConditionExpression="attribute_not_exists(pk)")
        else:
            t.put_item(Item=item, ConditionExpression="rev = :r", ExpressionAttributeValues={":r": rev})
    except t.meta.client.exceptions.ConditionalCheckFailedException:
        raise Bad("The book was changed by somebody else at the same moment, so nothing was saved. Read it again, then repeat your change.") from None


def _put_quests(t, sub, book, quests, now):
    with t.batch_writer() as batch:
        for k, q in quests.items():
            batch.put_item(Item=_stored({**q, "pk": _user(sub), "sk": f"quest#{book}.{k}", "updated": now, "deleted": bool(q.get("deleted"))}))


def _log(t, sub, book, change, was):
    data = base64.b64encode(zlib.compress(json.dumps(was, ensure_ascii=False).encode(), 6)).decode()
    parts = [data[i:i + PART] for i in range(0, len(data), PART)]
    for n, part in enumerate(parts):
        t.put_item(Item={"pk": f"quests#{sub}", "sk": f"log#{book}#{change}#{n:02d}", "data": part, "of": len(parts)})


def _prune(t, sub, book):
    keys = [i["sk"] for i in _query(t, f"quests#{sub}", f"log#{book}#", ProjectionExpression="pk, sk")]
    old = sorted({k.rsplit("#", 1)[0] for k in keys})[:-KEEP]
    _drop(t, sub, [k for k in keys if k.rsplit("#", 1)[0] in old])


def _drop(t, sub, keys):
    with t.batch_writer() as batch:
        for k in keys:
            batch.delete_item(Key={"pk": f"quests#{sub}", "sk": k})


def _need_book(t, sub, book):
    if not isinstance(book, str) or not _ID.fullmatch(book):
        raise Bad("book must be a book's id. list_books names them.")
    row, quests, ticks = _load(t, sub, book)
    if not row or row.get("deleted"):
        names = [i for i, _ in _books(t, sub)]
        raise Bad(f'There is no book "{book}".{_like(book, names)}' + (f" There are: {', '.join(names)}." if names else " There are none yet: save_book writes the first."))
    return row, quests, ticks


def _books(t, sub):
    return [(k, d) for k, d in (_row(i) for i in _query(t, _user(sub), "book#")) if not d.get("deleted")]


def _room(say, t, sub, book, after):
    """all books together stay small enough for a browser to keep"""
    size = lambda q: len(json.dumps(q, ensure_ascii=False))
    n = sum(size(q) for q in after.values()) + sum(size(_row(i)[1]) for i in _query(t, _user(sub), "quest#") if not i["sk"].startswith(f"quest#{book}."))
    if n > MAX_WORDS:
        say(f"All the books together would have {n} characters, at most {MAX_WORDS}. Say it shorter.")


def _gone(q, tick):
    """a quest that is taken out: kept aside with what was done in it, else gone"""
    return dict(q, aside=True) if tick else {"n": q.get("n", 0), "name": "", "area": "", "needs": [], "steps": [], "deleted": True}


# ---- what an agent can do ----
def list_books(t, sub, by, a):
    ticks, out, count = _ticks(t, sub), [], {}
    for i in _query(t, _user(sub), "quest#"):
        k, d = _row(i)
        if not d.get("deleted") and not d.get("aside"):
            book, _, q = k.partition(".")
            c = count.setdefault(book, [0, 0])
            c[0] += 1
            c[1] += bool(ticks.get(k, {}).get("done"))
    for k, d in _books(t, sub):
        out.append({"id": k, "name": d["name"], "quests": count.get(k, [0, 0])[0], "done": count.get(k, [0, 0])[1], **({"put_away": True} if d.get("aside") else {}),
                    **({"last_change": _said(d["change"])} if d.get("change") else {})})
    return {"books": out}


def _said(c):
    return {"by": c["by"], "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(c["at"] / 1000)), "did": c["did"], "quests": c["n"]}


def read_book(t, sub, by, a):
    row, quests, ticks = _need_book(t, sub, a.get("book"))
    there, only, brief = _there(quests), a.get("area"), a.get("brief") is True
    if only is not None and only not in {x["id"] for x in row["areas"]}:
        raise Bad(f"There is no area {json.dumps(only)[:60]} in this book.{_like(only, [x['id'] for x in row['areas']])}")
    states, out = _states(there, ticks), []
    for k, q in sorted(there.items(), key=lambda e: (e[1].get("n", 0), e[0])):
        if only is not None and q["area"] != only:
            continue
        done = ticks.get(k, {}).get("steps", set())
        one = {"id": k, "name": q["name"], "area": q["area"], "needs": q["needs"], "state": states[k], "x": q["x"], "y": q["y"]}
        if not brief:
            one.update({"icon": q["icon"], "size": q["size"], "text": q["text"], "steps": [{**s, "done": s["id"] in done} for s in q["steps"]]},
                       **{k2: q[k2] for k2 in ("shape", "color") if k2 in q}, **({"hidden_lines": True} if q.get("hidden") else {}))
        out.append(one)
    areas = [{**{k: x[k] for k in ("id", "name", "color", "pattern") if k in x}, **({"label": {"x": x["x"], "y": x["y"]}} if "x" in x else {})} for x in row["areas"]]
    aside = [{"id": k, "name": q["name"]} for k, q in quests.items() if q.get("aside") and not q.get("deleted")]
    return {"id": a["book"], "name": row["name"], "icon": row["icon"], "areas": areas, "quests": out, "done": sum(s == "done" for s in states.values()), "of": len(there),
            **({"put_aside": aside} if aside else {}), **({"put_away": True} if row.get("aside") else {}), **({"last_change": _said(row["change"])} if row.get("change") else {})}


def _check_list(say, v, name, most):
    if v is None:
        return []
    if not isinstance(v, list) or len(v) > most:
        say(f"{name} must be a list of at most {most}.")
        return []
    return v


def _save(t, sub, by, did, book, old, row, quests, ticks, now_there, say, gone=(), extra=None):
    """`now_there` = the quests the book has from now on (without aside). Checks, lays, writes, and says what came of it"""
    _whole(say, row["areas"], now_there)
    say.done()
    new = [k for k, q in now_there.items() if q.get("x") is None]
    _lay(say, row["areas"], now_there)
    after = {**{k: _gone(quests[k], ticks.get(k)) for k in gone}, **now_there}
    _room(say, t, sub, book, {**{k: q for k, q in quests.items() if k not in after}, **after})
    say.done()
    change = _commit(t, sub, book, by, did, old, row, quests, after)
    states = _states(now_there, ticks)
    aside = [k for k in gone if ticks.get(k)]
    return {"book": book, "changed": change["n"] if change else 0, "quests": len(now_there), "ready": [k for k, s in states.items() if s == "ready"][:30],
            **({"placed": {k: [now_there[k]["x"], now_there[k]["y"]] for k in new}} if 0 < len(new) <= 40 else {"placed_by_orbit": len(new)} if new else {}),
            **({"put_aside_with_progress": aside} if aside else {}), **({"removed": [k for k in gone if k not in aside]} if len(gone) > len(aside) else {}), **(extra or {}),
            **({} if change else {"note": "Everything was like that already; nothing was written."})}


def save_book(t, sub, by, a):
    say = _Say()
    _keys(say, a, {"book", "name", "icon", "areas", "quests", "only_area"}, "save_book")
    book = _id(say, a.get("book"), "book")
    say.done()
    old, quests, ticks = _load(t, sub, book)
    fresh = old is None or bool(old.get("deleted"))
    only = a.get("only_area")
    if fresh:
        if only is not None:
            raise Bad(f'There is no book "{book}" yet: write it without only_area first.')
        if len(_books(t, sub)) >= MAX_BOOKS:
            raise Bad(f"There are {MAX_BOOKS} books, the most there can be.")
    row = {} if fresh else {k: v for k, v in old.items() if k not in ("aside", "deleted")}
    if "name" in a or fresh:
        row["name"] = _words(say, a.get("name"), "name", MAX_NAME)
    if a.get("icon") is not None or fresh:
        row["icon"] = _icon(say, a.get("icon") or "book", "The book")
    row.setdefault("made", int(time.time() * 1000))
    was = {x["id"]: x for x in row.get("areas", [])}
    got = [x for x in (_area(say, x, was.get(x.get("id") if isinstance(x, dict) else None)) for x in _check_list(say, a.get("areas"), "areas", MAX_AREAS)) if x]
    for i in {x["id"] for x in got if x["id"] and sum(y["id"] == x["id"] for y in got) > 1}:
        say(f'The area id "{i}" is there twice.')
    if only is None and ("areas" in a or fresh):
        row["areas"] = got
    else:  # part of a book: areas that are named are changed or added, the others stay
        row["areas"] = list({**was, **{x["id"]: x for x in got}}.values())
    areas = {x["id"] for x in row["areas"]}
    if only is not None and only not in areas:
        say(f"only_area: there is no area {json.dumps(only)[:60]}.{say.like(only, areas)} Name it in areas.")
    if not isinstance(a.get("quests"), list) or not a["quests"]:
        say("quests must be a list with at least one quest.")
    there, new = _there(quests), {}
    keep = {k: q for k, q in there.items() if only is not None and q["area"] != only}
    n0 = max((q.get("n", 0) for q in keep.values()), default=-1) + 1
    for n, q in enumerate(_check_list(say, a.get("quests"), "quests", MAX_QUESTS) if isinstance(a.get("quests"), list) else []):
        if not isinstance(q, dict):
            say(f"Quest {n + 1} must be an object.")
            continue
        i = _id(say, q.get("id"), f"Quest {n + 1}")
        if not i:
            continue
        if i in new:
            say(f'The quest id "{i}" is there twice.')
        if i in keep:
            say(f'"{i}" is a quest of the area "{keep[i]["area"]}". Use change_quests to move it, or another id.')
        if only is not None and q.get("area", only) != only:
            say(f'Quest "{i}" is not in the area "{only}".')
        before = quests.get(i) if not (quests.get(i) or {}).get("deleted") else None
        base = {k: before[k] for k in ("x", "y") if k in before} if i in there else {}  # written anew: only its place stays, and the ids of its steps
        one = _quest(say, {"area": only, **q} if only is not None else q, None, f'Quest "{i}"', areas)
        if "steps" in q and before:
            one["steps"] = _steps(_Say(), q["steps"] or [], before.get("steps", []), "")
        new[i] = {**base, **one, "n": n0 + n if only is not None else n}
    for i in {q["area"] for q in keep.values()} - areas:
        say(f'The area "{i}" still has quests.')
    now = {**keep, **new}
    return _save(t, sub, by, "wrote" if only is None else "changed", book, old, row, quests, ticks, now, say, [k for k in there if k not in now])


def change_quests(t, sub, by, a):
    say = _Say()
    _keys(say, a, {"book", "name", "icon", "areas", "remove_areas", "add", "edit", "put_aside", "bring_back"}, "change_quests")
    row0, quests, ticks = _need_book(t, sub, a.get("book"))
    row = dict(row0)
    if "name" in a:
        row["name"] = _words(say, a["name"], "name", MAX_NAME)
    if a.get("icon") is not None:
        row["icon"] = _icon(say, a["icon"], "The book")
    was = {x["id"]: x for x in row["areas"]}
    for x in _check_list(say, a.get("areas"), "areas", MAX_AREAS):
        x = _area(say, x, was.get(x.get("id") if isinstance(x, dict) else None))
        if x and x["id"]:
            was[x["id"]] = x
    for i in _check_list(say, a.get("remove_areas"), "remove_areas", MAX_AREAS):
        if was.pop(i if isinstance(i, str) else "", None) is None:
            say(f"remove_areas: there is no area {json.dumps(i)[:60]}.")
    row["areas"] = list(was.values())
    now = {k: dict(q) for k, q in _there(quests).items()}
    gone, lost = [], {}
    for i in _check_list(say, a.get("put_aside"), "put_aside", MAX_QUESTS):
        if not isinstance(i, str) or i not in now:
            say(f"put_aside: there is no quest {json.dumps(i)[:60]}.{say.like(i, now)}")
            continue
        now.pop(i)
        gone.append(i)
    for i in _check_list(say, a.get("bring_back"), "bring_back", MAX_QUESTS):
        q = quests.get(i) if isinstance(i, str) else None
        if not q or not q.get("aside") or q.get("deleted"):
            say(f"bring_back: no quest {json.dumps(i)[:60]} was put aside.")
            continue
        q = {k: v for k, v in q.items() if k not in ("aside", "x", "y")}  # its old place may be taken
        now[i] = dict(q, needs=[k for k in q["needs"] if k in now])
    n = max((q.get("n", 0) for q in quests.values()), default=-1) + 1
    for q in _check_list(say, a.get("add"), "add", MAX_QUESTS):
        i = _id(say, q.get("id") if isinstance(q, dict) else None, "add")
        if not i:
            continue
        if i in now:
            say(f'add: there is a quest "{i}" already. Use edit for it.')
            continue
        before = quests.get(i) or {}
        one = _quest(say, q, None, f'Quest "{i}"', was)
        if before.get("steps") and "steps" in q:
            one["steps"] = _steps(_Say(), q["steps"] or [], before["steps"], "")
        now[i], n = {**one, "n": n}, n + 1
        gone = [k for k in gone if k != i]
    for q in _check_list(say, a.get("edit"), "edit", MAX_QUESTS):
        i = q.get("id") if isinstance(q, dict) else None
        if not isinstance(i, str) or i not in now:
            say(f"edit: there is no quest {json.dumps(i)[:60]}.{say.like(i, now)}")
            continue
        now[i] = _quest(say, q, now[i], f'Quest "{i}"', was)
    for k, q in now.items():  # what needed a quest that is gone needs it no more
        cut = [x for x in q["needs"] if x in gone]
        if cut:
            q["needs"] = [x for x in q["needs"] if x not in gone]
            lost[k] = cut
        if q["area"] not in was:
            say(f'Quest "{k}" is in the area "{q["area"]}", which is not there any more.')
    return _save(t, sub, by, "changed", a["book"], row0, row, quests, ticks, now, say, gone, {"needs_taken_out": lost} if lost else None)


def remove_book(t, sub, by, a):
    row, quests, ticks = _need_book(t, sub, a.get("book"))
    if row.get("aside"):
        return {"book": a["book"], "note": "It was put away already."}
    _commit(t, sub, a["book"], by, "removed", row, dict(row, aside=True), {}, {})
    return {"book": a["book"], "put_away": True, "note": "The user's progress is kept. undo_last_change or save_book brings the book back."}


def undo_last_change(t, sub, by, a, change=None):
    """`change` = the one the user saw: another one is not undone unseen"""
    row, quests, ticks = _need_book(t, sub, a.get("book"))
    book, c = a["book"], row.get("change")
    if change is not None and (c or {}).get("id") != change:
        raise Bad("changed since")
    if not c:
        raise Bad("There is no change left to undo in this book.")
    parts = sorted(_query(t, f"quests#{sub}", f"log#{book}#{c['id']}#", ConsistentRead=True), key=lambda i: i["sk"])
    if not parts or len(parts) != int(parts[0]["of"]):
        raise Bad("The last change is too old to be undone.")
    was = json.loads(zlib.decompress(base64.b64decode("".join(p["data"] for p in parts))))
    now, before = _now(row, *quests.values()), was["book"]
    back = {k: q if q else _gone(quests.get(k) or {"n": 0}, ticks.get(k)) for k, q in was["quests"].items()}
    if before is None:  # the change wrote the book: without it there is none. With progress it is put away
        done = any(ticks.get(k) for k in quests)
        before = dict(row, aside=True, change=None) if done else {"name": "", "areas": [], "deleted": True}
        if done:
            back = {}
    _put_book(t, sub, book, row, before, now)
    _put_quests(t, sub, book, back, now)
    _drop(t, sub, [p["sk"] for p in parts])
    return {"book": book, "undone": _said(c), **({"next_to_undo": _said(before["change"])} if before.get("change") else {})}


def list_icons(t, sub, by, a):
    return {"icons": ICONS, "note": "For quests, steps and books. A step without an icon gets the pencil, a quest the book."}
