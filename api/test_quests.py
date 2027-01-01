"""Tests for the quest books' agent side (EV0-150): the layout, the tools, undo, the keys and /mcp. Plain unittest, no AWS:
`python3 -m unittest discover -s api`. The table is a stand-in that knows the few expressions the code uses."""
import contextlib
import io
import json
import math
import os
import re
import time
import types
import unittest
from decimal import Decimal
from unittest import mock

from test_lambda_plan import api

agents = api.agents  # the very modules the Lambda has loaded
quests, quest_map = agents.quests, agents.quests.quest_map


class Failed(Exception):
    pass


def storable(v):
    """what DynamoDB would take: no floats, nothing unknown"""
    if isinstance(v, dict):
        return all(isinstance(k, str) and storable(x) for k, x in v.items())
    if isinstance(v, list):
        return all(storable(x) for x in v)
    return v is None or isinstance(v, (str, bool, int, Decimal))


class Table:
    def __init__(self):
        self.items, self.writes = {}, []
        self.meta = types.SimpleNamespace(client=types.SimpleNamespace(exceptions=types.SimpleNamespace(ConditionalCheckFailedException=Failed)))

    def put_item(self, Item, ConditionExpression=None, ExpressionAttributeValues=None, ExpressionAttributeNames=None):
        key = (Item["pk"], Item["sk"])
        old = self.items.get(key)
        ok = {None: True, "attribute_not_exists(pk)": old is None, "rev = :r": old is not None and old.get("rev") == (ExpressionAttributeValues or {}).get(":r"),
              "attribute_not_exists(pk) OR #u < :u": old is None or old["updated"] < (ExpressionAttributeValues or {}).get(":u", 0)}[ConditionExpression]
        if not ok:
            raise Failed()
        assert storable(Item), Item
        assert len(json.dumps(Item, default=str).encode()) < 400_000
        self.items[key] = dict(Item)
        self.writes.append(key)

    def get_item(self, Key, ConsistentRead=False):
        i = self.items.get((Key["pk"], Key["sk"]))
        return {"Item": dict(i)} if i else {}

    def delete_item(self, Key):
        self.items.pop((Key["pk"], Key["sk"]), None)
        self.writes.append((Key["pk"], Key["sk"]))

    def update_item(self, Key, UpdateExpression, ConditionExpression, ExpressionAttributeValues):
        old, v = self.items.get((Key["pk"], Key["sk"])), ExpressionAttributeValues
        if old is None or old.get("tally", v[":was"]) != v[":was"]:
            raise Failed()
        for name, val in re.findall(r"(\w+) = (:\w+)", UpdateExpression):
            old[name] = v[val]

    def query(self, KeyConditionExpression, ExpressionAttributeValues=None, ExclusiveStartKey=None, **_):
        v = ExpressionAttributeValues or {}
        pk, start = (v[":p"], v[":s"]) if v else (KeyConditionExpression, "")
        mine = sorted(k for k in self.items if k[0] == pk and k[1].startswith(start) and (not ExclusiveStartKey or k > ExclusiveStartKey))
        out = {"Items": [dict(self.items[k]) for k in mine[:50]]}
        if len(mine) > 50:
            out["LastEvaluatedKey"] = mine[49]
        return out

    def batch_writer(self):
        table = self

        class Batch:
            def __enter__(self):
                self.seen = set()
                return self

            def __exit__(self, *a):
                return False

            def put_item(self, Item):
                assert (Item["pk"], Item["sk"]) not in self.seen
                self.seen.add((Item["pk"], Item["sk"]))
                table.put_item(Item)

            def delete_item(self, Key):
                table.delete_item(Key)
        return Batch()


SUB, OTHER = "aaaaaaaa-1111", "bbbbbbbb-2222"
AREAS = [{"id": "basics", "name": "Basics", "color": "blue"}, {"id": "bases", "name": "Bases", "color": "mint"}]


def small(**more):
    return {"book": "path", "name": "Path", "icon": "chart", "areas": AREAS, "quests": [
        {"id": "start", "name": "Start", "area": "basics", "size": "big", "icon": "flag", "steps": [{"text": "Read it", "icon": "book"}, "Say it in your own words"]},
        {"id": "candles", "name": "Candles", "area": "basics", "needs": ["start"]},
        {"id": "cup", "name": "Cup with handle", "area": "bases", "icon": "cup", "needs": ["candles"], "text": "A round rest."}], **more}


def long(n=126):
    """a book with every pattern: a path, fans of three, rows, a collection with far needs"""
    areas = [{"id": a, "name": a.title(), "color": quests.COLORS[i % 5], **({"pattern": p} if p else {})} for i, (a, p) in enumerate([("path", "line"), ("bases", "fan"), ("tools", "grid"), ("charts", "lattice"), ("mind", None), ("risk", None)])]
    out = []
    for i in range(n):
        a = areas[min(5, i * 6 // n)]["id"]
        mine = [q["id"] for q in out if q["area"] == a]
        needs = [] if a in ("tools",) else [mine[(len(mine) - 1) // 3 if a in ("bases", "mind") else -1]] if mine and a != "charts" else ["q3"] if i > 3 else []
        out.append({"id": f"q{i}", "name": f"Quest {i}", "area": a, "size": "big" if not mine else "tiny" if a == "bases" and len(mine) > 3 else "small", "needs": needs,
                    "icon": list(quests.ICONS)[i % 37], "steps": [{"text": f"Do {i}", "icon": "pencil"}, "Look again"], "text": "Words " * 20, **({"hidden_lines": True} if a == "charts" else {})})
    return {"book": "long", "name": "Long", "areas": areas, "quests": out}


class Base(unittest.TestCase):
    def setUp(self):
        self.t = Table()

    def do(self, name, /, sub=SUB, by="Claude", **a):
        return getattr(quests, name)(self.t, sub, by, a)

    def bad(self, name, /, **a):
        was = dict(self.t.items)
        with self.assertRaises(quests.Bad) as e:
            self.do(name, **a)
        self.assertEqual(self.t.items, was, "nothing is saved when something is wrong")
        return str(e.exception)

    def tick(self, quest, book="path", sub=SUB, steps=(), done=True):
        k = (f"user#{sub}", f"tick#{book}.{quest}")
        self.t.items[k] = {"pk": k[0], "sk": k[1], "updated": 5, "deleted": False, **({"done": 1000} if done else {}), **({"steps": {s: 1000 for s in steps}} if steps else {})}

    def row(self, quest, book="path", sub=SUB):
        return self.t.items.get((f"user#{sub}", f"quest#{book}.{quest}"))

    def shape(self, sub=SUB):
        """everything the app sees but the times"""
        return {k: {a: b for a, b in v.items() if a not in ("updated", "rev", "change")} for k, v in self.t.items.items() if k[0] == f"user#{sub}" and not v.get("deleted")}


def apart(test, rows):
    test.assertEqual([(a["id"], b["id"]) for a, b, *_ in quest_map.overlaps(rows)], [])


class Map(unittest.TestCase):
    def laid(self, book):
        rows = [dict({"size": "small", "needs": [], "hidden": False}, **q) for q in book["quests"]]
        quest_map.lay(book["areas"], rows)
        return rows

    def test_no_quest_on_another(self):
        for n in (1, 2, 7, 40, 126, 300, 500):
            rows = self.laid(long(n))
            self.assertTrue(all("x" in q for q in rows))
            apart(self, rows)

    def test_overlaps_are_found(self):
        a = {"id": "a", "size": "big", "x": 0, "y": 0}
        self.assertEqual(len(quest_map.overlaps([a, {"id": "b", "size": "small", "x": 1.0, "y": 0}])), 1)
        self.assertEqual(quest_map.overlaps([a, {"id": "b", "size": "small", "x": 1.1, "y": 0}]), [])
        self.assertEqual(len(quest_map.overlaps([{**a, "x": -0.01}, {"id": "b", "size": "tiny", "x": 0.02, "y": -0.01}])), 1)

    def test_what_is_there_never_moves(self):
        book = long(126)
        rows = self.laid(book)
        was = {q["id"]: (q["x"], q["y"]) for q in rows}
        more = [{"id": f"n{i}", "size": "small", "needs": [f"q{i * 9}"], "area": book["quests"][i * 9]["area"]} for i in range(12)]
        more += [{"id": f"z{i}", "size": "small", "needs": ["q50"] if not i else [f"z{i - 1}"], "area": "new"} for i in range(5)]
        quest_map.lay(book["areas"] + [{"id": "new"}], rows + more)
        self.assertEqual({q["id"]: (q["x"], q["y"]) for q in rows}, was)
        apart(self, rows + more)

    def test_a_new_one_stands_near_what_it_needs(self):
        rows = self.laid(long(126))
        new = {"id": "new", "size": "small", "needs": ["q5"], "area": "path"}
        quest_map.lay([], rows + [new])
        p = next(q for q in rows if q["id"] == "q5")
        self.assertLess(math.hypot(new["x"] - p["x"], new["y"] - p["y"]), 4.5)

    def test_a_row_of_500_and_500_alone(self):
        t0 = time.time()
        apart(self, self.laid({"areas": [{"id": "a", "pattern": "line"}], "quests": [{"id": f"q{i}", "area": "a", "needs": [f"q{i - 1}"] if i else []} for i in range(500)]}))
        apart(self, self.laid({"areas": [{"id": "a", "pattern": "fan"}], "quests": [{"id": f"q{i}", "area": "a", "needs": [f"q{i - 1}"] if i else []} for i in range(500)]}))
        apart(self, self.laid({"areas": [{"id": f"a{i}"} for i in range(40)], "quests": [{"id": f"q{i}", "area": f"a{i % 40}"} for i in range(500)]}))
        self.assertLess(time.time() - t0, 6)


class Books(Base):
    def test_write_read_list(self):
        r = self.do("save_book", **small())
        self.assertEqual((r["changed"], r["quests"], r["ready"]), (3, 3, ["start"]))
        b = self.do("read_book", book="path")
        self.assertEqual([(q["id"], q["state"]) for q in b["quests"]], [("start", "ready"), ("candles", "later"), ("cup", "later")])
        self.assertEqual([s["text"] for s in b["quests"][0]["steps"]], ["Read it", "Say it in your own words"])
        self.assertEqual(b["quests"][0]["steps"][0]["icon"], "book")
        self.assertNotIn("icon", b["quests"][0]["steps"][1])
        self.assertEqual(self.do("list_books")["books"][0]["quests"], 3)
        self.assertEqual(len(self.do("read_book", book="path", area="bases", brief=True)["quests"]), 1)
        row = self.t.items[(f"user#{SUB}", "book#path")]
        self.assertEqual((row["change"]["by"], row["change"]["did"], row["change"]["n"], row["rev"]), ("Claude", "wrote", 3, 1))

    def test_a_long_book_in_one_call_or_by_area(self):
        b = long()
        self.assertEqual(self.do("save_book", **b)["quests"], 126)
        by_area = {**b, "book": "parts"}
        first = b["areas"][0]["id"]
        self.do("save_book", **{**by_area, "quests": [q for q in b["quests"] if q["area"] == first]})
        for a in b["areas"][1:]:
            self.do("save_book", book="parts", only_area=a["id"], quests=[{k: v for k, v in q.items() if k != "area"} for q in b["quests"] if q["area"] == a["id"]])
        self.assertEqual(self.do("read_book", book="parts", brief=True)["of"], 126)
        rows = [dict(v, id=k[1]) for k, v in self.t.items.items() if k[1].startswith("quest#parts.")]
        apart(self, [dict(q, x=float(q["x"]), y=float(q["y"])) for q in rows])

    def test_written_again_the_same_writes_nothing(self):
        self.do("save_book", **small())
        was = dict(self.t.items)
        self.assertEqual(self.do("save_book", **small())["changed"], 0)
        self.assertEqual(self.t.items, was)

    def test_what_is_wrong_is_named_all_at_once(self):
        b = small()
        b["quests"][1].update(needs=["strat"], icon="cadle", size="huge", parent="start")
        b["quests"][2].update(area="base", x=3)
        words = self.bad("save_book", **b)
        for part in ("strat", "Did you mean start", "cadle", "huge", 'unknown field "parent"', "no area", "Did you mean bases", "x and y are both", "Nothing was saved"):
            self.assertIn(part, words)
        b = small()
        b["quests"][0].update(steps=[{"text": "x", "icon": "hammer"}])
        self.assertIn('no icon "hammer"', self.bad("save_book", **b))

    def test_circles_and_overlaps(self):
        b = small()
        b["quests"][0]["needs"] = ["cup"]
        self.assertRegex(self.bad("save_book", **b), r"circle.*(start needs cup needs candles needs start|cup needs candles needs start needs cup|candles needs start needs cup needs candles)")
        b = small()
        b["quests"][0].update(x=0, y=0)
        b["quests"][1].update(x=0.5, y=0)
        self.assertRegex(self.bad("save_book", **b), r'"candles" .*"start".*stand on each other')

    def test_limits(self):
        q = lambda i, **m: {"id": f"q{i}", "name": "n", "area": "basics", **m}
        for quests_, words in (([q(i) for i in range(501)], "at most 500"), ([q(0, text="x" * 2001)], "at most 2000"), ([q(0, steps=["s"] * 13)], "at most 12"), ([q(0, name="n" * 81)], "at most 80"),
                               ([q(0, id="Big One")], "1 to 40 of a-z"), ([q(0, steps=["x" * 201])], "at most 200"), ([q(0), q(0)], "twice"), ([], "at least one"), ([q(0, x=1e999, y=0)], "numbers from -500"), ([q(0, needs=["q0"])], "needs itself")):
            self.assertIn(words, self.bad("save_book", **small(quests=quests_)))
        for i in range(quests.MAX_BOOKS):
            self.do("save_book", **small(book=f"b{i}"))
        self.assertIn("the most there can be", self.bad("save_book", **small()))
        with mock.patch.object(quests, "MAX_WORDS", 3000):
            self.assertIn("Say it shorter", self.bad("change_quests", book="b1", edit=[{"id": "cup", "text": "x" * 1500}]))

    def test_an_endless_list_of_mistakes_is_still_quick(self):
        t0 = time.time()
        words = self.bad("save_book", **small(quests=[{"id": f"q{i}", "name": "n", "area": "basics", "icon": "xx", "needs": [f"nobody-{j}" for j in range(12)]} for i in range(500)]))
        self.assertIn("more.", words)
        self.assertLess(time.time() - t0, 3)


class Progress(Base):
    def setUp(self):
        super().setUp()
        self.do("save_book", **small())
        self.step = self.row("start")["steps"][0]["id"]
        self.tick("start", steps=[self.step])
        self.tick("cup")

    def ticks(self):
        return {k: v for k, v in self.t.items.items() if k[1].startswith("tick#")}

    def test_no_tool_touches_a_tick(self):
        was, self.t.writes = json.dumps(sorted((k, v) for k, v in self.ticks().items())), []
        self.do("change_quests", book="path", edit=[{"id": "start", "name": "Begin", "steps": []}], put_aside=["cup"])
        self.do("save_book", **small(quests=[{"id": "other", "name": "Other", "area": "bases"}]))
        self.do("undo_last_change", book="path")
        self.do("undo_last_change", book="path")
        self.do("remove_book", book="path")
        self.do("read_book", book="path"), self.do("list_books"), self.do("list_icons")
        self.assertEqual(json.dumps(sorted((k, v) for k, v in self.ticks().items())), was)
        self.assertFalse([k for k in self.t.writes if k[1].startswith("tick#") or not k[1].startswith(("book#", "quest#", "log#"))])
        for bad in ({"done": True}, {"state": "done"}, {"ticks": {}}):
            self.assertIn("unknown field", self.bad("change_quests", book="path", edit=[{"id": "start", **bad}]))

    def test_it_is_read(self):
        b = self.do("read_book", book="path")
        self.assertEqual({q["id"]: q["state"] for q in b["quests"]}, {"start": "done", "candles": "ready", "cup": "done"})
        self.assertEqual([s["done"] for s in b["quests"][0]["steps"]], [True, False])
        self.assertEqual((b["done"], b["of"]), (2, 3))

    def test_steps_keep_their_ids(self):
        ids = lambda: {s["text"]: s["id"] for s in self.row("start")["steps"]}
        was = ids()
        self.do("change_quests", book="path", edit=[{"id": "start", "steps": ["New first", "Read it", "Say it in your own word"]}])
        now = ids()
        self.assertEqual((now["Read it"], now["Say it in your own word"]), (was["Read it"], was["Say it in your own words"]))
        self.assertNotIn(now["New first"], was.values())
        self.do("change_quests", book="path", edit=[{"id": "start", "steps": [{"id": now["Read it"], "text": "Something else entirely", "icon": "lens"}]}])
        self.assertEqual(self.row("start")["steps"], [{"id": was["Read it"], "text": "Something else entirely", "icon": "lens"}])
        # written anew as a whole: the same words, the same ids
        self.do("save_book", **small())
        self.assertEqual(len(set(s["id"] for s in self.row("start")["steps"])), 2)

    def test_taken_out_with_progress_is_put_aside(self):
        r = self.do("save_book", **small(quests=[{"id": "start", "name": "Start", "area": "basics"}]))
        self.assertEqual((r["put_aside_with_progress"], r["removed"]), (["cup"], ["candles"]))
        self.assertTrue(self.row("cup")["aside"])
        self.assertEqual(self.row("cup")["name"], "Cup with handle")
        self.assertTrue(self.row("candles")["deleted"])
        self.assertEqual(self.do("read_book", book="path")["put_aside"], [{"id": "cup", "name": "Cup with handle"}])
        self.do("change_quests", book="path", bring_back=["cup"])
        self.assertNotIn("aside", self.row("cup"))

    def test_places_stay(self):
        place = lambda: {k: (self.row(k)["x"], self.row(k)["y"]) for k in ("start", "candles", "cup")}
        was = place()
        b = small()
        b["quests"] += [{"id": f"n{i}", "name": "New", "area": "bases", "needs": ["cup"]} for i in range(6)]
        b["areas"] = AREAS + [{"id": "more", "name": "More", "color": "coral"}]
        b["quests"] += [{"id": f"m{i}", "name": "More", "area": "more"} for i in range(6)]
        self.do("save_book", **b)
        self.assertEqual(place(), was)
        self.do("change_quests", book="path", edit=[{"id": "cup", "x": 40, "y": 40}])
        self.assertEqual(place()["cup"], (40, 40))


class Changes(Base):
    def setUp(self):
        super().setUp()
        self.do("save_book", **small())

    def test_add_edit_put_aside_in_one(self):
        r = self.do("change_quests", book="path", add=[{"id": "double", "name": "Double", "area": "bases", "needs": ["start"]}], edit=[{"id": "cup", "icon": "gem"}], put_aside=["candles"])
        self.assertEqual(r["needs_taken_out"], {"cup": ["candles"]})
        self.assertEqual((self.row("cup")["icon"], self.row("cup")["text"], self.row("cup")["needs"]), ("gem", "A round rest.", []))
        self.assertEqual(self.do("read_book", book="path")["of"], 3)

    def test_mistakes(self):
        for a, words in (({"edit": [{"id": "cap"}]}, "Did you mean cup"), ({"add": [{"id": "cup", "name": "x", "area": "bases"}]}, "already"), ({"put_aside": ["no"]}, "no quest"), ({"bring_back": ["cup"]}, "was put aside"),
                         ({"remove_areas": ["bases"]}, "not there any more"), ({"edit": [{"id": "start", "needs": ["cup"]}]}, "circle"), ({"areas": [{"id": "new"}]}, "name must be"), ({"edit": "cup"}, "must be a list")):
            self.assertIn(words, self.bad("change_quests", book="path", **a))
        self.assertIn("Did you mean path", self.bad("read_book", book="pat"))

    def test_two_at_the_same_moment(self):
        real = quests._put_book

        def late(*a):
            self.t.items[(f"user#{SUB}", "book#path")]["rev"] += 1
            return real(*a)
        with mock.patch.object(quests, "_put_book", late), self.assertRaises(quests.Bad) as e:
            self.do("change_quests", book="path", edit=[{"id": "cup", "name": "x"}])
        self.assertIn("same moment", str(e.exception))
        self.assertEqual(self.row("cup")["name"], "Cup with handle")

    def test_undo_step_by_step_back_to_nothing(self):
        states = [self.shape()]
        self.do("change_quests", book="path", edit=[{"id": "cup", "name": "Cup", "x": 30, "y": 3}])
        states.append(self.shape())
        self.do("change_quests", book="path", add=[{"id": "new", "name": "New", "area": "bases"}], put_aside=["candles"], areas=[{"id": "bases", "name": "All bases"}])
        states.append(self.shape())
        self.do("save_book", **small(quests=[{"id": "one", "name": "One", "area": "basics"}]))
        states.append(self.shape())
        self.do("remove_book", book="path")
        for was in reversed(states):
            r = self.do("undo_last_change", book="path")
            self.assertEqual(self.shape(), was)
        self.assertEqual(r["next_to_undo"]["did"], "wrote")
        self.do("undo_last_change", book="path")
        self.assertEqual(self.shape(), {})
        self.assertEqual([k for k in self.t.items if k[0] == f"quests#{SUB}"], [])

    def test_undo_tells_the_app(self):
        u = self.row("cup")["updated"]
        self.do("change_quests", book="path", edit=[{"id": "cup", "name": "x"}])
        v = self.row("cup")["updated"]
        self.do("undo_last_change", book="path")
        self.assertTrue(u < v < self.row("cup")["updated"])

    def test_undoing_the_first_writing_keeps_what_was_done(self):
        self.tick("start")
        self.do("undo_last_change", book="path")
        row = self.t.items[(f"user#{SUB}", "book#path")]
        self.assertTrue(row["aside"])
        self.assertNotIn("change", row)
        self.assertEqual(self.row("start")["name"], "Start")

    def test_an_added_quest_with_progress_is_put_aside_by_undo(self):
        self.do("change_quests", book="path", add=[{"id": "new", "name": "New", "area": "bases"}])
        self.tick("new")
        self.do("undo_last_change", book="path")
        self.assertTrue(self.row("new")["aside"])
        self.assertEqual(self.row("new")["name"], "New")

    def test_only_so_many_are_kept(self):
        for i in range(quests.KEEP + 5):
            self.do("change_quests", book="path", edit=[{"id": "cup", "name": f"n{i}"}])
        self.assertEqual(len([k for k in self.t.items if k[0] == f"quests#{SUB}"]), quests.KEEP)
        for _ in range(quests.KEEP):
            self.do("undo_last_change", book="path")
        self.assertIn("too old", self.bad("undo_last_change", book="path"))

    def test_a_big_change_is_kept_in_parts(self):
        with mock.patch.object(quests, "PART", 500):
            self.do("save_book", **long())
            self.do("save_book", **{**long(), "quests": long()["quests"][:5]})
            self.assertGreater(len([k for k in self.t.items if k[1].startswith("log#long")]), 3)
            self.do("undo_last_change", book="long")
        self.assertEqual(self.do("read_book", book="long", brief=True)["of"], 126)


class App(Base):
    def test_sync_brings_the_book_and_undo_from_the_app(self):
        self.do("save_book", **small())
        with mock.patch.object(api, "TABLE", self.t):
            rows = json.loads(api.sync(f"user#{SUB}", {"since": 0})["body"])["changes"]
            self.assertEqual(sorted(r["kind"] for r in rows), ["book", "quest", "quest", "quest"])
            change = next(r for r in rows if r["kind"] == "book")["change"]
            self.assertEqual(agents.undo(self.t, SUB, {"book": "path", "change": "older"})[0], 409)
            self.assertEqual(agents.undo(self.t, OTHER, {"book": "path", "change": change["id"]})[0], 409)
            self.assertEqual(agents.undo(self.t, SUB, {"book": "path", "change": change["id"]})[0], 200)
            self.assertEqual(agents.undo(self.t, SUB, {"book": "path"})[0], 400)
        self.assertEqual(self.shape(), {})

    def test_the_icons_are_the_apps(self):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/ui/quests/drawings.ts"), encoding="utf-8") as f:
            self.assertEqual(set(re.findall(r"^  (\w+): \[", f.read(), re.M)), set(quests.ICONS))


HOST = "abc.lambda-url.ap-southeast-2.on.aws"


class Mcp(Base):
    def setUp(self):
        super().setUp()
        self.key = agents.make_key(self.t, SUB, {"name": "Claude"})[1]["key"]

    def call(self, body, key=None, method="POST", **headers):
        """through the Lambda's own door"""
        h = {"host": HOST, "content-type": "application/json", "authorization": f"Bearer {self.key if key is None else key}", **{k.replace("_", "-"): v for k, v in headers.items()}}
        raw = body if isinstance(body, str) else json.dumps(body)
        with mock.patch.object(api, "TABLE", self.t):
            r = api.handler({"requestContext": {"http": {"method": method, "path": "/mcp"}}, "headers": {k: v for k, v in h.items() if v is not None}, "body": raw}, None)
        return r["statusCode"], json.loads(r["body"]) if r["body"] else None, r["headers"]

    def rpc(self, method, params=None, i=1, **h):
        return self.call({"jsonrpc": "2.0", "id": i, "method": method, **({"params": params} if params is not None else {})}, **h)

    def tool(self, name, /, key=None, **a):
        status, r, _ = self.rpc("tools/call", {"name": name, "arguments": a}, key=key)
        self.assertEqual(status, 200)
        return r["result"]["isError"], r["result"]["content"][0]["text"]

    def test_an_older_client(self):
        s, r, _ = self.rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "x", "version": "1"}})
        self.assertEqual((s, r["result"]["protocolVersion"]), (200, "2025-06-18"))
        self.assertIn("only the user can tick", r["result"]["instructions"])
        self.assertEqual(self.rpc("initialize", {"protocolVersion": "1999-01-01"})[1]["result"]["protocolVersion"], "2025-11-25")
        self.assertEqual(self.call({"jsonrpc": "2.0", "method": "notifications/initialized"}, mcp_protocol_version="2025-06-18")[:2], (202, None))
        self.assertEqual(self.rpc("ping", mcp_protocol_version="2025-06-18")[1]["result"], {})
        r = self.rpc("tools/list", mcp_protocol_version="2025-06-18")[1]["result"]
        self.assertEqual({x["name"] for x in r["tools"]}, {"list_books", "read_book", "save_book", "change_quests", "remove_book", "undo_last_change", "list_icons"})
        self.assertNotIn("resultType", r)
        self.assertEqual(self.rpc("ping", mcp_protocol_version="2020-01-01")[0], 400)
        s, r, _ = self.call([{"jsonrpc": "2.0", "id": 1, "method": "ping"}, {"jsonrpc": "2.0", "method": "notifications/x"}, {"jsonrpc": "2.0", "id": 2, "method": "no"}])
        self.assertEqual((s, [x.get("id") for x in r], r[1]["error"]["code"]), (200, [1, 2], -32601))
        self.assertEqual(self.call([{"jsonrpc": "2.0", "id": 1, "method": "ping"}], mcp_protocol_version="2025-06-18")[0], 400)

    def modern(self, method, params=None, **h):
        meta = {"io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}}
        head = {"mcp_protocol_version": "2026-07-28", "mcp_method": method, **({"mcp_name": params["name"]} if params and "name" in params else {}), **h}
        return self.rpc(method, {**(params or {}), "_meta": meta}, **head)

    def test_todays_client(self):
        r = self.modern("server/discover")[1]["result"]
        self.assertEqual((r["supportedVersions"], r["resultType"]), (["2026-07-28"], "complete"))
        self.assertEqual(self.modern("tools/list")[1]["result"]["resultType"], "complete")
        self.assertFalse(self.modern("tools/call", {"name": "list_icons"})[1]["result"]["isError"])
        self.assertEqual(self.modern("tools/call", {"name": "list_icons"}, mcp_name="=?base64?bGlzdF9pY29ucw==?=")[0], 200)
        for h in ({"mcp_method": "tools/call"}, {"mcp_method": None}, {"mcp_protocol_version": "2025-06-18"}):
            s, r, _ = self.modern("tools/list", **h)
            self.assertEqual((s, r["error"]["code"]), (400, -32020))
        self.assertEqual(self.modern("tools/call", {"name": "list_icons"}, mcp_name="save_book")[1]["error"]["code"], -32020)
        s, r, _ = self.modern("nothing/here")
        self.assertEqual((s, r["error"]["code"]), (404, -32601))
        self.assertEqual(self.rpc("tools/list", {"_meta": {"io.modelcontextprotocol/protocolVersion": "2031-01-01"}})[1]["error"]["data"]["supported"], ["2026-07-28"])
        self.assertEqual(self.rpc("tools/list", {}, mcp_protocol_version="2026-07-28")[1]["error"]["code"], -32602)

    def test_what_is_no_request(self):
        self.assertEqual(self.call("{")[1]["error"]["code"], -32700)
        self.assertEqual(self.call("[" * 100_000)[0], 400)
        for m in ({}, [], "x", {"jsonrpc": "2.0", "id": 1}, {"jsonrpc": "2.0", "id": None, "method": "ping"}, {"jsonrpc": "2.0", "id": 1, "method": "ping", "params": []}):
            self.assertEqual(self.call(json.dumps(m))[0], 400, m)
        self.assertEqual(self.rpc("tools/call", {"name": "sync"})[1]["error"]["code"], -32602)
        self.assertEqual(self.rpc("tools/call", {"name": ["x"]})[1]["error"]["code"], -32602)
        self.assertEqual(self.rpc("tools/call", {"name": "read_book", "arguments": []})[1]["error"]["code"], -32602)
        self.assertEqual(self.call("", method="GET")[0], 405)
        self.assertEqual(self.call("x" * (agents.MAX_REQUEST + 1))[0], 413)

    def test_only_with_a_key(self):
        for k in ("", "x", "orbit_" + "a" * 43, self.key[:-1], self.key + "a", "sneaky\n" + self.key):
            s, r, h = self.rpc("tools/list", key=k)
            self.assertEqual((s, h.get("www-authenticate")), (401, "Bearer"), k)
        self.assertEqual(self.rpc("tools/list", authorization=None)[0], 401)
        self.assertEqual(self.rpc("tools/list", origin="https://evil.example")[0], 403)
        self.assertEqual(self.rpc("tools/list", origin=f"https://{HOST}")[0], 200)

    def test_a_removed_key_stops_at_once(self):
        i = agents.keys(self.t, SUB)[1]["agents"][0]["id"]
        self.assertEqual(agents.remove_key(self.t, OTHER, {"id": i})[0], 200)  # another user's word about it does nothing
        self.assertEqual(self.rpc("tools/list")[0], 200)
        agents.remove_key(self.t, SUB, {"id": i})
        self.assertEqual(self.rpc("tools/list")[0], 401)
        self.assertEqual([k for k in self.t.items if "agentkey" in "".join(k)], [])
        # and if only half of it was removed
        self.key = agents.make_key(self.t, SUB, {"name": "x"})[1]["key"]
        del self.t.items[next(k for k in self.t.items if k[1].startswith("agentkey#"))]
        self.assertEqual(self.rpc("tools/list")[0], 401)

    def test_a_key_opens_only_its_owners_books(self):
        other = agents.make_key(self.t, OTHER, {"name": "B"})[1]["key"]
        self.assertFalse(self.tool("save_book", **small())[0])
        self.assertEqual(json.loads(self.tool("list_books", key=other)[1]), {"books": []})
        for name in ("read_book", "undo_last_change", "remove_book", "change_quests"):
            bad, words = self.tool(name, key=other, book="path")
            self.assertTrue(bad and "no book" in words, words)
        self.assertFalse(self.tool("save_book", key=other, **small(name="Mine"))[0])
        self.assertEqual(json.loads(self.tool("read_book", book="path")[1])["name"], "Path")

    def test_a_key_opens_nothing_else(self):
        with mock.patch.object(api, "TABLE", self.t), mock.patch.object(api, "_keys", lambda: {}):
            for method, path in (("POST", "/sync"), ("GET", "/notes"), ("GET", "/settings"), ("POST", "/files/links"), ("GET", "/agents"), ("POST", "/agents"), ("POST", "/quests/undo"), ("POST", "/account/delete")):
                r = api.handler({"requestContext": {"http": {"method": method, "path": path}}, "headers": {"Authorization": f"Bearer {self.key}"}, "body": "{}"}, None)
                self.assertEqual(r["statusCode"], 401, path)

    def test_a_key_is_kept_only_as_its_fingerprint_and_never_logged(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out), mock.patch.dict(agents._DO, {"list_icons": lambda *a: 1 / 0}):
            bad, words = self.tool("list_icons")
            self.tool("save_book", **small())
        self.assertTrue(bad)
        self.assertIn("ZeroDivisionError", out.getvalue())
        everything = json.dumps([[*k, v] for k, v in self.t.items.items()], default=str) + out.getvalue() + words + json.dumps(agents.keys(self.t, SUB))
        self.assertNotIn(self.key, everything)
        self.assertNotIn(self.key[6:20], everything)

    def test_keys(self):
        self.assertEqual(agents.make_key(self.t, SUB, {"name": " \x00 "})[0], 400)
        self.assertEqual(agents.make_key(self.t, SUB, [])[0], 400)
        for i in range(agents.MAX_KEYS - 1):
            self.assertEqual(agents.make_key(self.t, SUB, {"name": "n" * 99})[0], 200)
        self.assertEqual(agents.make_key(self.t, SUB, {"name": "one more"})[0], 409)
        a = agents.keys(self.t, SUB)[1]["agents"]
        self.assertEqual((len(a), a[0]["used"], set(a[0]), max(len(x["name"]) for x in a)), (10, None, {"id", "name", "made", "used"}, 60))
        self.rpc("tools/list")
        self.assertTrue(next(x for x in agents.keys(self.t, SUB)[1]["agents"] if x["name"] == "Claude")["used"])
        self.assertEqual(agents.remove_key(self.t, SUB, {"id": "../x"})[0], 400)

    def test_not_too_often(self):
        now = [1_800_000_000]
        with mock.patch.object(agents.time, "time", lambda: now[0]), mock.patch.object(agents, "PER_DAY", agents.PER_MINUTE + 5):
            got = [self.rpc("ping")[0] for _ in range(agents.PER_MINUTE + 1)]
            self.assertEqual(got, [200] * agents.PER_MINUTE + [429])
            self.assertEqual(self.rpc("ping")[2]["retry-after"], str(60 - now[0] % 60))
            now[0] += 60
            self.assertEqual([self.rpc("ping")[0] for _ in range(6)], [200] * 5 + [429])
            now[0] += 86400
            self.assertEqual(self.rpc("ping")[0], 200)

    def test_account_deletion_takes_the_keys_and_the_log(self):
        self.tool("save_book", **small())
        agents.make_key(self.t, OTHER, {"name": "B"})
        pool = types.SimpleNamespace(admin_delete_user=lambda **k: None, exceptions=types.SimpleNamespace(UserNotFoundException=KeyError))
        with mock.patch.object(api, "TABLE", self.t), mock.patch.object(api, "POOL_ID", "p"), mock.patch.object(api, "_client", lambda n: pool), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(api.delete_account({"sub": SUB, "username": "u"}, {"confirm": "DELETE"})["statusCode"], 200)
        self.assertEqual(self.rpc("tools/list")[0], 401)
        self.assertTrue(all(OTHER in k[0] or v.get("sub") == OTHER for k, v in self.t.items.items()))

    def test_every_tool_says_what_it_takes(self):
        for x in agents.TOOLS:
            self.assertEqual(x["inputSchema"]["type"], "object")
            self.assertLess(len(json.dumps(x)), 9000)
        keys = set(next(x for x in agents.TOOLS if x["name"] == "save_book")["inputSchema"]["properties"]["quests"]["items"]["properties"])
        self.assertEqual(keys, quests.QUEST_KEYS)


if __name__ == "__main__":
    unittest.main()
