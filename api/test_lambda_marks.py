"""Tests for day marks on the server: the row kinds "mark" and "day" (plain unittest, no AWS):
`python3 -m unittest discover -s api`. The stand-ins for boto3 and the in-memory table come from test_lambda_plan.py."""
import json
import unittest

from test_lambda_plan import TABLE, api

MARK = {"kind": "mark", "id": "m1", "name": "Xmas break", "icon": "tree", "color": "#6E9A7E", "from": "2026-12-24", "to": "2027-01-03", "updated": 2000}
DAY = {"kind": "day", "id": "2026-12-18", "crossed": True, "updated": 2000}


class CleanMark(unittest.TestCase):
    def test_a_mark_keeps_what_it_is(self):
        self.assertEqual(api._clean("mark", {**MARK, "yearly": True}), {"name": "Xmas break", "icon": "tree", "color": "#6E9A7E", "from": "2026-12-24", "to": "2027-01-03", "yearly": True, "updated": 2000, "deleted": False})

    def test_an_emoji_stays_whole(self):
        for e in ("🎄", "👨‍👩‍👧", "🇦🇺", "❤️"):
            self.assertEqual(api._clean("mark", {**MARK, "icon": e})["icon"], e)

    def test_unknown_keys_and_bad_values_are_dropped(self):
        out = api._clean("mark", {**MARK, "body": "x", "files": [], "color": "green", "to": "soon", "yearly": "yes", "extra": 1})
        self.assertEqual(set(out), {"name", "icon", "from", "updated", "deleted"})
        self.assertNotIn("to", api._clean("mark", {**MARK, "to": "2026-12-01"}))  # before its first day
        self.assertNotIn("to", api._clean("mark", {**MARK, "to": "2026-12-24"}))  # the same day
        self.assertEqual(api._clean("mark", {**MARK, "from": "24 Dec"})["from"], "")

    def test_name_and_icon_are_short_and_plain(self):
        out = api._clean("mark", {**MARK, "name": "  a\u0000b" + "x" * 100, "icon": "tree" * 10})
        self.assertEqual(out["name"], ("ab" + "x" * 100)[: api.MAX_MARK_NAME])
        self.assertEqual(len(out["icon"]), api.MAX_ICON)
        self.assertEqual(api._clean("mark", {**MARK, "name": None, "icon": 3})["name"], "")

    def test_a_day(self):
        self.assertEqual(api._clean("day", DAY), {"crossed": True, "updated": 2000, "deleted": False})
        self.assertEqual(api._clean("day", {**DAY, "crossed": False})["crossed"], False)
        self.assertNotIn("crossed", api._clean("day", {**DAY, "crossed": "yes", "body": "x"}))

    def test_notes_tags_and_views_are_as_before(self):
        self.assertEqual(api._clean("tag", {"kind": "tag", "id": "b", "updated": 5, "color": "#AABBCC", "icon": "x", "from": "2026-12-24"}), {"color": "#AABBCC", "updated": 5, "deleted": False})
        n = api._clean("note", {"kind": "note", "id": "a", "body": "x", "created": 1, "updated": 2, "icon": "tree", "from": "2026-12-24", "crossed": True})
        self.assertEqual(set(n), {"body", "created", "updated", "deleted"})


class SyncMarks(unittest.TestCase):
    def setUp(self):
        TABLE.items.clear()

    def sync(self, changes, since=0):
        return json.loads(api.sync("user#1", {"since": since, "changes": changes})["body"])

    def test_marks_and_days_come_back_to_another_device(self):
        res = self.sync([MARK, DAY])
        self.assertEqual(res["accepted"], 2)
        self.assertEqual(res["kinds"], ["note", "tag", "view", "mark", "day", "book", "quest", "tick"])
        back = {(r["kind"], r["id"]): r for r in self.sync([])["changes"]}
        self.assertEqual(back[("mark", "m1")]["to"], "2027-01-03")
        self.assertIs(back[("day", "2026-12-18")]["crossed"], True)

    def test_newer_wins_and_deletes_reach_the_others(self):
        self.sync([MARK])
        self.assertEqual(self.sync([{**MARK, "name": "Old", "updated": 1500}])["accepted"], 0)
        self.assertEqual(self.sync([{**MARK, "deleted": True, "updated": 3000}])["accepted"], 1)
        self.assertIs({r["id"]: r for r in self.sync([])["changes"]}["m1"]["deleted"], True)

    def test_a_day_needs_a_date_and_a_mark_a_day(self):
        self.assertEqual(self.sync([{**DAY, "id": "today"}])["accepted"], 0)
        self.assertEqual(self.sync([{**MARK, "from": "soon"}])["accepted"], 0)
        # a deleted mark still reaches the others, whatever its day was
        self.assertEqual(self.sync([{**MARK, "id": "m2", "from": None, "deleted": True}])["accepted"], 1)

    def test_old_apps_are_not_hurt(self):
        self.sync([MARK, DAY, {"kind": "note", "id": "a", "body": "x", "created": 1, "updated": 2}])
        rows = [r for r in (api._row(i) for i in api._all("user#1")) if r and r["kind"] == "note"]
        self.assertEqual([r["id"] for r in rows], ["a"])
        self.assertEqual(self.sync([{**MARK, "kind": "sticker", "id": "s"}])["accepted"], 0)


if __name__ == "__main__":
    unittest.main()
