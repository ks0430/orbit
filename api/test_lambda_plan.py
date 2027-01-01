"""Tests for what the API keeps of a planned note: timed, repeat, star (plain unittest, no AWS):
`python3 -m unittest discover -s api`. The file routes and the rest are in test_lambda_function.py.

boto3 is not needed: a stand-in is put in its place before the Lambda is loaded, with a table kept in memory.
"""
import json
import os
import sys
import types
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))


class _Failed(Exception):
    pass


class _Table:
    def __init__(self):
        self.items = {}
        self.meta = types.SimpleNamespace(client=types.SimpleNamespace(exceptions=types.SimpleNamespace(ConditionalCheckFailedException=_Failed)))

    def put_item(self, Item, ConditionExpression=None, ExpressionAttributeNames=None, ExpressionAttributeValues=None):
        old = self.items.get((Item["pk"], Item["sk"]))
        if old is not None and not old["updated"] < ExpressionAttributeValues[":u"]:
            raise _Failed()
        self.items[(Item["pk"], Item["sk"])] = dict(Item)

    def get_item(self, Key, ConsistentRead=False):
        i = self.items.get((Key["pk"], Key["sk"]))
        return {"Item": dict(i)} if i else {}

    def query(self, **kw):
        pk = kw["KeyConditionExpression"]
        return {"Items": [dict(i) for (p, _), i in sorted(self.items.items()) if p == pk]}


def _load():
    table = _Table()
    boto3 = types.ModuleType("boto3")
    boto3.resource = lambda name: types.SimpleNamespace(Table=lambda n: table)
    boto3.client = lambda *a, **k: types.SimpleNamespace()  # the file store is not used here (see test_lambda_function.py)
    cond = types.ModuleType("boto3.dynamodb.conditions")
    cond.Key = lambda name: types.SimpleNamespace(eq=lambda v: v)
    dynamodb = types.ModuleType("boto3.dynamodb")
    botocore = types.ModuleType("botocore")
    config = types.ModuleType("botocore.config")
    config.Config = lambda **kw: kw
    fakes = {"boto3": boto3, "boto3.dynamodb": dynamodb, "boto3.dynamodb.conditions": cond, "botocore": botocore, "botocore.config": config}
    # only while the module loads, so the other test file's stand-ins are not disturbed
    with mock.patch.dict(sys.modules, fakes):
        sys.modules.pop("lambda_function", None)
        sys.path.insert(0, HERE)
        try:
            import lambda_function
        finally:
            sys.path.remove(HERE)
            sys.modules.pop("lambda_function", None)
    return lambda_function, table


api, TABLE = _load()
NOTE = {"kind": "note", "id": "a", "body": "Water bill #bills", "created": 1000, "updated": 2000}


def clean(**more):
    return api._clean("note", {**NOTE, **more})


class Repeat(unittest.TestCase):
    def test_every_kind_is_kept(self):
        for every in ("day", "week", "month", "quarter", "year"):
            self.assertEqual(clean(repeat={"every": every})["repeat"], {"every": every})

    def test_n_and_d(self):
        self.assertEqual(clean(repeat={"every": "week", "n": 2})["repeat"], {"every": "week", "n": 2})
        self.assertEqual(clean(repeat={"every": "month", "n": 6, "d": 31})["repeat"], {"every": "month", "n": 6, "d": 31})
        self.assertEqual(clean(repeat={"every": "year", "d": 29})["repeat"], {"every": "year", "d": 29})
        # a float that is a whole number is a whole number
        self.assertEqual(clean(repeat={"every": "day", "n": 3.0})["repeat"], {"every": "day", "n": 3})

    def test_what_is_not_a_rule_is_dropped(self):
        for bad in (None, "month", 3, [], {}, {"every": "hour"}, {"every": ["month"]}, {"n": 2}, {"every": None}):
            self.assertNotIn("repeat", clean(repeat=bad), bad)

    def test_bad_parts_go_the_rule_stays(self):
        for n in (1, 0, -2, 100, 2.5, "2", True, None, float("nan"), [2]):
            self.assertEqual(clean(repeat={"every": "month", "n": n})["repeat"], {"every": "month"}, n)
        for d in (28, 32, 0, 30.5, "31", True, None):
            self.assertEqual(clean(repeat={"every": "month", "d": d})["repeat"], {"every": "month"}, d)
        # a day of the month means nothing for days and weeks
        self.assertEqual(clean(repeat={"every": "week", "d": 31})["repeat"], {"every": "week"})
        self.assertEqual(clean(repeat={"every": "day", "n": 2, "d": 30})["repeat"], {"every": "day", "n": 2})

    def test_unknown_keys_are_dropped(self):
        self.assertEqual(clean(repeat={"every": "quarter", "until": 5, "alert": "1d", "x": {"y": 1}})["repeat"], {"every": "quarter"})


class TimedAndStar(unittest.TestCase):
    def test_only_true_is_kept(self):
        self.assertIs(clean(star=True)["star"], True)
        self.assertIs(clean(timed=True, at=5000)["timed"], True)
        for bad in (False, None, 1, "true", "yes", [], {}):
            self.assertNotIn("star", clean(star=bad), bad)
            self.assertNotIn("timed", clean(timed=bad, at=5000), bad)

    def test_a_clock_time_needs_a_place(self):
        self.assertNotIn("timed", clean(timed=True))
        self.assertNotIn("timed", clean(timed=True, at="soon"))

    def test_absent_stays_absent(self):
        out = clean()
        for k in ("timed", "repeat", "star", "at", "log", "status"):
            self.assertNotIn(k, out)
        self.assertEqual(out, {"body": "Water bill #bills", "created": 1000, "updated": 2000, "deleted": False})

    def test_together_with_what_was_there(self):
        out = clean(status="todo", at=1766358000000, timed=True, star=True, repeat={"every": "quarter"}, log=[{"t": 1500, "k": "status", "s": "todo"}], extra="x")
        self.assertEqual(out, {"body": "Water bill #bills", "created": 1000, "updated": 2000, "deleted": False, "status": "todo", "at": 1766358000000,
                               "log": [{"t": 1500, "k": "status", "s": "todo"}], "timed": True, "star": True, "repeat": {"every": "quarter"}})

    def test_tags_never_get_them(self):
        out = api._clean("tag", {"kind": "tag", "id": "bills", "updated": 5, "star": True, "timed": True, "repeat": {"every": "week"}, "color": "#5B7DB1"})
        self.assertEqual(out, {"updated": 5, "deleted": False, "color": "#5B7DB1"})


class Sync(unittest.TestCase):
    def setUp(self):
        TABLE.items.clear()

    def rows(self, res):
        return {r["id"]: r for r in json.loads(res["body"])["changes"]}

    def test_the_fields_come_back_to_another_device(self):
        api.sync("user#1", {"since": 0, "changes": [{**NOTE, "status": "todo", "at": 9000, "star": True, "repeat": {"every": "month", "d": 31}}]})
        back = self.rows(api.sync("user#1", {"since": 0, "changes": []}))["a"]
        self.assertEqual(back["repeat"], {"every": "month", "d": 31})
        self.assertIs(back["star"], True)
        self.assertNotIn("timed", back)

    def test_an_old_app_that_sends_them_back_keeps_them(self):
        # an app from before these fields keeps the whole row it was given and sends all of it again when it edits the note
        api.sync("user#1", {"since": 0, "changes": [{**NOTE, "at": 9000, "timed": True, "star": True, "repeat": {"every": "week"}}]})
        got = self.rows(api.sync("user#1", {"since": 0, "changes": []}))["a"]
        api.sync("user#1", {"since": 0, "changes": [{**got, "body": "Water bill (paid online) #bills", "updated": 3000}]})
        back = self.rows(api.sync("user#1", {"since": 0, "changes": []}))["a"]
        self.assertEqual((back["body"], back["timed"], back["star"], back["repeat"]), ("Water bill (paid online) #bills", True, True, {"every": "week"}))

    def test_a_change_without_them_takes_them_off(self):
        # last write wins on the whole row: a newer version without the fields is a note without them
        api.sync("user#1", {"since": 0, "changes": [{**NOTE, "star": True, "repeat": {"every": "week"}}]})
        api.sync("user#1", {"since": 0, "changes": [{**NOTE, "updated": 3000}]})
        back = self.rows(api.sync("user#1", {"since": 0, "changes": []}))["a"]
        self.assertNotIn("star", back)
        self.assertNotIn("repeat", back)

    def test_an_older_change_does_not_win(self):
        api.sync("user#1", {"since": 0, "changes": [{**NOTE, "star": True}]})
        res = json.loads(api.sync("user#1", {"since": 0, "changes": [{**NOTE, "updated": 1500}]})["body"])
        self.assertEqual(res["accepted"], 0)
        self.assertIs(self.rows(api.sync("user#1", {"since": 0, "changes": []}))["a"]["star"], True)


if __name__ == "__main__":
    unittest.main()
