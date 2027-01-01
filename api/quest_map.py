"""Where the quests of a book stand on its map (EV0-149/150; pure). Places are in grid units (66 px at 100%).

A place is given once, when a quest is written, and kept with it: what comes later is laid around what is there, so a map
that is known by heart never moves. New areas are laid as a block in their pattern, near what they need; single new quests
stand near their own. An agent may also give a place itself."""
import math
import sys

sys.setrecursionlimit(max(sys.getrecursionlimit(), 6000))  # a book may be one line of 500 quests

# how far each size reaches with its outer ring (src/lib/quests.ts: RADIUS and reach / UNIT), and the room between two
REACH = {"tiny": 14 / 66, "small": 21 / 66, "big": 33 * 1.3 / 66}
GAP = 0.07
PATTERNS = ("line", "fan", "grid", "lattice")
MARGIN = 0.85  # around an area, for its name and some sky


def reach(q):
    return REACH[q["size"]]


def _cells(quests):
    cells = {}
    for q in quests:
        cells.setdefault((math.floor(q["x"] / 1.4), math.floor(q["y"] / 1.4)), []).append(q)
    return cells


def _near(cells, x, y):
    cx, cy = math.floor(x / 1.4), math.floor(y / 1.4)
    return [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in cells.get((cx + i, cy + j), ())]


def overlaps(quests):
    """pairs that stand on each other: (a, b, how far apart they are, how far they must be)"""
    cells, out = _cells(quests), []
    for a in quests:
        for b in _near(cells, a["x"], a["y"]):
            if a["id"] < b["id"]:
                d, need = math.hypot(a["x"] - b["x"], a["y"] - b["y"]), reach(a) + reach(b) + GAP
                if d < need - 0.005:
                    out.append((a, b, d, need))
    return out


# ---- one area as a block, around 0, 0 ----
def _depths(mine):
    """how deep each stands below the area's own beginnings"""
    by, out = {q["id"]: q for q in mine}, {}

    def deep(q):
        if q["id"] not in out:
            out[q["id"]] = 0
            out[q["id"]] = max((deep(by[k]) + 1 for k in q["needs"] if k in by), default=0)
        return out[q["id"]]
    for q in mine:
        deep(q)
    return out


def pattern_for(mine):
    """the one that suits, where the agent names none"""
    ids = {q["id"] for q in mine}
    kids = {}
    for q in mine:
        for k in q["needs"][:1]:
            if k in ids:
                kids[k] = kids.get(k, 0) + 1
    if sum(kids.values()) < len(mine) / 2:  # hardly joined
        return "lattice" if len(mine) >= 15 else "grid"
    return "fan" if max(kids.values()) >= 3 else "line"


def _line(mine):
    """from left to right, one column for each step of depth"""
    deep, cols, at, x, before = _depths(mine), {}, {}, 0.0, 0.0
    for q in mine:
        cols.setdefault(deep[q["id"]], []).append(q)
    for d in sorted(cols):
        col = cols[d]
        wide = max(reach(q) for q in col)
        x += before + wide + 0.75 if d else 0
        before = wide
        up, down = reach(col[0]), reach(col[0])
        at[col[0]["id"]] = (x, 0.0)
        for i, q in enumerate(col[1:]):
            r = reach(q)
            if i % 2:
                down += r + 0.45
                at[q["id"]] = (x, down)
                down += r
            else:
                up += r + 0.45
                at[q["id"]] = (x, -up)
                up += r
    return at


def _fan(mine):
    """from the top down, each over the ones that come from it"""
    by = {q["id"]: q for q in mine}
    kids, tops, at = {}, [], {}
    for q in mine:
        up = next((k for k in q["needs"] if k in by), None)
        if up is None:
            tops.append(q)
        else:
            kids.setdefault(up, []).append(q)

    width = {}

    def wide(q):
        if q["id"] not in width:
            width[q["id"]] = max(2 * reach(q) + 0.35, sum(wide(k) for k in kids.get(q["id"], [])))
        return width[q["id"]]
    for q in mine:
        wide(q)

    def put(q, x, y):
        at[q["id"]] = (x, y)
        row = kids.get(q["id"], [])
        left = x - sum(width[k["id"]] for k in row) / 2
        for k in row:
            put(k, left + width[k["id"]] / 2, y + reach(q) + reach(k) + (0.75 if len(row) < 5 else 1.0))
            left += width[k["id"]]
    left = 0.0
    for q in tops:
        put(q, left + width[q["id"]] / 2, 0.0)
        left += width[q["id"]] + 0.3
    return at


def _grid(mine):
    big = max(reach(q) for q in mine)
    step, n = max(1.2, 2 * big + 0.4), max(1, round(math.sqrt(len(mine) * 1.5)))
    return {q["id"]: (i % n * step, i // n * step) for i, q in enumerate(mine)}


def _lattice(mine):
    big = max(reach(q) for q in mine)
    step, n = max(0.92, 2 * big + 0.2), max(2, min(10, round(math.sqrt(len(mine) * 3))))
    return {q["id"]: (i % n * step, (i // n + (i % n % 2) / 2) * step * 1.15) for i, q in enumerate(mine)}


BLOCKS = {"line": _line, "fan": _fan, "grid": _grid, "lattice": _lattice}


# ---- on the map ----
def _rects(placed):
    """what is taken: each area as a whole where its quests stand together, else quest by quest"""
    groups, out = {}, []
    for q in placed:
        groups.setdefault(q["area"], []).append(q)
    for mine in groups.values():
        box = (min(q["x"] - reach(q) for q in mine), min(q["y"] - reach(q) for q in mine), max(q["x"] + reach(q) for q in mine), max(q["y"] + reach(q) for q in mine))
        if (box[2] - box[0]) * (box[3] - box[1]) <= 6 + 4.5 * len(mine):
            out.append(box)
        else:
            out += [(q["x"] - reach(q), q["y"] - reach(q), q["x"] + reach(q), q["y"] + reach(q)) for q in mine]
    return out


def _place_block(mine, placed, pattern):
    at = BLOCKS[pattern](mine)
    b = (min(at[q["id"]][0] - reach(q) for q in mine), min(at[q["id"]][1] - reach(q) for q in mine), max(at[q["id"]][0] + reach(q) for q in mine), max(at[q["id"]][1] + reach(q) for q in mine))
    w, h = b[2] - b[0] + 2 * MARGIN, b[3] - b[1] + 2 * MARGIN
    if not placed:
        ox, oy = 0.0, 0.0
    else:
        rects, by = _rects(placed), {q["id"]: q for q in placed}
        whole = (min(r[0] for r in rects), min(r[1] for r in rects), max(r[2] for r in rects), max(r[3] for r in rects))
        # the lines that come in from outside: from where, to which spot of the block
        ties = [(by[k]["x"], by[k]["y"], at[q["id"]][0] - b[0] + MARGIN, at[q["id"]][1] - b[1] + MARGIN) for q in mine if not q.get("hidden") for k in q["needs"] if k in by][:12]
        mx, my = (whole[0] + whole[2]) / 2, (whole[1] + whole[3]) / 2

        def cost(x, y):
            tie = sum(math.hypot(x + tx - px, y + ty - py) for px, py, tx, ty in ties) / len(ties) if ties else 0
            # a map wider than high, and no far corners
            W = max(whole[2], x + w) - min(whole[0], x)
            H = max(whole[3], y + h) - min(whole[1], y)
            return tie + 0.45 * max(W, H * 1.75) + 0.12 * math.hypot(x + w / 2 - mx, (y + h / 2 - my) * 1.5)
        step = max(0.5, (whole[2] - whole[0] + 2 * w) / 70, (whole[3] - whole[1] + 2 * h) / 50)
        nx, ny = int((whole[2] - whole[0] + w) / step) + 2, int((whole[3] - whole[1] + h) / step) + 2
        spots = sorted((cost(x, y), x, y) for x in (whole[0] - w + i * step for i in range(nx + 1)) for y in (whole[1] - h + j * step for j in range(ny + 1)))
        m = 0.1
        ox, oy = next(((x, y) for _, x, y in spots if all(x + w <= r[0] + m or x >= r[2] - m or y + h <= r[1] + m or y >= r[3] - m for r in rects)), (whole[2], whole[1]))
    for q in mine:
        q["x"], q["y"] = round(ox + MARGIN + at[q["id"]][0] - b[0], 2), round(oy + MARGIN + at[q["id"]][1] - b[1], 2)


def _place_one(q, placed, lines):
    """beside what it needs, else beside its area, in the nearest free spot that lies on no line"""
    by = {p["id"]: p for p in placed}
    own = [by[k] for k in q["needs"] if k in by] or [p for p in placed if p["area"] == q["area"]][-1:] or placed[-1:]
    if not own:
        q["x"], q["y"] = 0.0, 0.0
        return
    cx, cy = sum(p["x"] for p in own) / len(own), sum(p["y"] for p in own) / len(own)
    cells, r, best = _cells(placed), reach(q), None
    d = reach(own[0]) + r + 0.55 if len(own) == 1 else 0.0
    # away from where its own came from, so that a row goes on
    back = [by[k] for p in own for k in p["needs"] if k in by]
    ahead = math.atan2(cy - sum(p["y"] for p in back) / len(back), cx - sum(p["x"] for p in back) / len(back)) if back else 0.0
    for ring in range(400):
        for i in range(24):
            turn = (i + 1) // 2 * (1 if i % 2 else -1) * math.pi / 12
            x, y = round(cx + math.cos(ahead + turn) * d, 2), round(cy + math.sin(ahead + turn) * d, 2)
            if any(math.hypot(p["x"] - x, p["y"] - y) < reach(p) + r + 0.28 for p in _near(cells, x, y)):
                continue
            c = abs(turn) * 0.35 + 3 * sum(_to_line(x, y, *s) < r + 0.12 for s in lines)
            if best is None or c < best[0]:
                best = (c, x, y)
        if best and (best[0] < 3 or ring > 8):
            break
        d += 0.3
    q["x"], q["y"] = best[1], best[2]


def _to_line(x, y, x1, y1, x2, y2):
    dx, dy = x2 - x1, y2 - y1
    k = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / ((dx * dx + dy * dy) or 1)))
    return math.hypot(x - x1 - k * dx, y - y1 - k * dy)


def lay(areas, quests):
    """gives every quest without a place one (`x`, `y` are written into it); the others stay where they are"""
    placed = [q for q in quests if q.get("x") is not None]
    have = {q["area"] for q in placed}
    todo = [q for q in quests if q.get("x") is None]
    for a in areas:
        mine = [q for q in todo if q["area"] == a["id"]]
        if mine and a["id"] not in have:
            _place_block(mine, placed, a.get("pattern") or pattern_for(mine))
            placed += mine
    singles = [q for q in todo if q.get("x") is None]
    if singles:
        deep = _depths(quests)
        for q in sorted(singles, key=lambda q: deep[q["id"]]):
            by = {p["id"]: p for p in placed}
            lines = [(by[k]["x"], by[k]["y"], p["x"], p["y"]) for p in placed if not p.get("hidden") for k in p["needs"] if k in by]
            _place_one(q, placed, lines)
            placed.append(q)
