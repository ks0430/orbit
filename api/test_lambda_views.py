"""Tests for saved views on the server: the row kind "view" (plain unittest, no AWS): `python3 -m unittest discover -s api`.
The stand-ins for boto3 and the in-memory table come from test_lambda_plan.py."""
import json
import unittest

from test_lambda_plan import TABLE, api

VIEW = {"kind": "view", "id": "v1", "name": "Trading", "filter": {"tags": ["B点", "Risk"], "statuses": [], "star": False}, "span": "month", "order": 0, "updated": 2000}


class CleanView(unittest.TestCase):
    def test_a_view_keeps_what_it_is(self):
        self.assertEqual(api._clean("view", VIEW), {"name": "Trading", "filter": {"tags": ["B点", "Risk"], "statuses": [], "star": False}, "span": "month", "order": 0, "updated": 2000, "deleted": False})

    def test_unknown_keys_and_note_fields_are_dropped(self):
        out = api._clean("view", {**VIEW, "body": "x", "star": True, "status": "todo", "files": [], "extra": 1})
        self.assertEqual(set(out), {"name", "filter", "span", "order", "updated", "deleted"})

    def test_the_filter_is_cleaned(self):
        f = api._clean("view", {**VIEW, "filter": {"tags": ["#B点", "b点", "", 3, None, " Risk "], "statuses": ["doing", "later", "todo", "none", 1], "star": "yes", "x": 1}})["filter"]
        self.assertEqual(f, {"tags": ["B点", "Risk"], "statuses": ["todo", "doing", "none"], "star": False})
        self.assertEqual(api._clean("view", {**VIEW, "filter": "tags"})["filter"], {"tags": [], "statuses": [], "star": False})
        self.assertIs(api._clean("view", {**VIEW, "filter": {"star": True}})["filter"]["star"], True)
        many = api._clean("view", {**VIEW, "filter": {"tags": [f"t{i}" for i in range(100)]}})["filter"]["tags"]
        self.assertEqual(len(many), api.MAX_VIEW_TAGS)

    def test_span_order_and_name(self):
        for bad in ("year", None, 3, ["month"]):
            self.assertNotIn("span", api._clean("view", {**VIEW, "span": bad}), bad)
        for bad, want in ((True, 0), ("2", 0), (float("nan"), 0), (1e9, 0), (3.0, 3), (-2, -2)):
            self.assertEqual(api._clean("view", {**VIEW, "order": bad})["order"], want, bad)
        self.assertEqual(api._clean("view", {**VIEW, "name": "x" * 100})["name"], "x" * api.MAX_VIEW_NAME)
        self.assertEqual(api._clean("view", {**VIEW, "name": None})["name"], "")

    def test_notes_and_tags_are_as_before(self):
        self.assertEqual(api._clean("tag", {"kind": "tag", "id": "b", "updated": 5, "name": "x", "filter": {}}), {"updated": 5, "deleted": False})
        self.assertNotIn("filter", api._clean("note", {"kind": "note", "id": "a", "body": "x", "created": 1, "updated": 2, "filter": {}, "span": "day"}))


class SyncViews(unittest.TestCase):
    def setUp(self):
        TABLE.items.clear()

    def sync(self, changes, since=0):
        return json.loads(api.sync("user#1", {"since": since, "changes": changes})["body"])

    def test_a_view_comes_back_to_another_device(self):
        res = self.sync([VIEW])
        self.assertEqual(res["accepted"], 1)
        self.assertEqual(res["kinds"][:3], ["note", "tag", "view"])
        back = {r["id"]: r for r in self.sync([])["changes"]}["v1"]
        self.assertEqual((back["kind"], back["name"], back["span"], back["filter"]["tags"]), ("view", "Trading", "month", ["B点", "Risk"]))

    def test_newer_wins_older_does_not(self):
        self.sync([VIEW])
        self.assertEqual(self.sync([{**VIEW, "name": "Old", "updated": 1500}])["accepted"], 0)
        self.assertEqual(self.sync([{**VIEW, "name": "Markets", "updated": 3000}])["accepted"], 1)
        self.assertEqual({r["id"]: r for r in self.sync([])["changes"]}["v1"]["name"], "Markets")

    def test_a_delete_reaches_the_others(self):
        self.sync([VIEW])
        self.sync([{**VIEW, "deleted": True, "updated": 3000}])
        self.assertIs({r["id"]: r for r in self.sync([])["changes"]}["v1"]["deleted"], True)

    def test_notes_route_and_old_apps(self):
        self.sync([VIEW, {"kind": "note", "id": "a", "body": "x", "created": 1, "updated": 2}])
        # GET /notes (scripts) lists notes only
        rows = [r for r in (api._row(i) for i in api._all("user#1")) if r and r["kind"] == "note"]
        self.assertEqual([r["id"] for r in rows], ["a"])
        # an unknown kind is still skipped
        self.assertEqual(self.sync([{**VIEW, "kind": "board", "id": "b"}])["accepted"], 0)


if __name__ == "__main__":
    unittest.main()
