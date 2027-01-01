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


class Chats(unittest.TestCase):
    """EV0-142: a chat = a view with a picture and a pin"""
    FILE = {"id": "0f8fad5b-d9cb-469f-a165-70867728950e", "name": "me.jpg", "type": "image/jpeg", "size": 1000, "w": 10, "h": 10, "thumb": True}

    def setUp(self):
        TABLE.items.clear()

    def sync(self, changes, since=0):
        return json.loads(api.sync("user#1", {"since": since, "changes": changes})["body"])

    def view(self):
        return self.sync([])["changes"][0]

    def test_picture_and_pin_are_cleaned(self):
        c = lambda **k: api._clean("view", {**VIEW, **k})
        self.assertEqual(c(picture={"emoji": "🏠", "color": "#f3e0ce", "x": 1}, pinned=True)["picture"], {"emoji": "🏠", "color": "#F3E0CE"})
        self.assertEqual(c(picture={"file": self.FILE})["picture"]["file"], self.FILE)
        for bad in (None, "x", 3, [], {}, {"color": "red"}, {"emoji": 4}, {"file": {"id": "../x"}}):
            self.assertIsNone(c(picture=bad)["picture"], bad)
        for bad in (None, 1, "true"):
            self.assertNotIn("pinned", c(pinned=bad), bad)
        self.assertNotIn("picture", c())

    def test_they_reach_another_device(self):
        self.sync([{**VIEW, "picture": {"emoji": "🏠"}, "pinned": True}])
        self.assertEqual((self.view()["picture"], self.view()["pinned"]), ({"emoji": "🏠"}, True))

    def test_an_older_app_does_not_take_them_off(self):
        self.sync([{**VIEW, "picture": {"emoji": "🏠"}, "pinned": True}])
        res = self.sync([{**VIEW, "name": "New", "updated": 3000}])
        self.assertEqual(res["changes"][0]["picture"], {"emoji": "🏠"})
        self.assertEqual((self.view()["name"], self.view()["picture"], self.view()["pinned"]), ("New", {"emoji": "🏠"}, True))

    def test_tucked_away(self):
        """EV0-144: cleaned, synced, and not taken off by an app that does not know it"""
        for bad in (None, 1, "true"):
            self.assertNotIn("tucked", api._clean("view", {**VIEW, "tucked": bad}), bad)
        self.sync([{**VIEW, "pinned": False, "tucked": True}])
        self.assertIs(self.view()["tucked"], True)
        self.sync([{**VIEW, "name": "New", "picture": None, "pinned": True, "updated": 3000}])
        self.assertEqual((self.view()["name"], self.view()["pinned"], self.view()["tucked"]), ("New", True, True))
        self.sync([{**VIEW, "tucked": False, "updated": 4000}])
        self.assertIs(self.view()["tucked"], False)

    def test_taking_them_off_is_kept(self):
        self.sync([{**VIEW, "picture": {"emoji": "🏠"}, "pinned": True}])
        self.sync([{**VIEW, "picture": None, "pinned": False, "updated": 3000}])
        self.assertEqual((self.view()["picture"], self.view()["pinned"]), (None, False))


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
