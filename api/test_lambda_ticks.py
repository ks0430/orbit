"""Tests for a quest's progress in /sync (EV0-149), plain unittest, no AWS: `python3 -m unittest discover -s api`."""
import json
import unittest

from test_lambda_plan import TABLE, api

PK = "user#1"
OLD = 1_700_000_000_000


def send(pk=PK, since=0, **c):
    return json.loads(api.sync(pk, {"since": since, "changes": [{"kind": "tick", "id": "path.cup", "updated": OLD, **c}] if c else []})["body"])


def tick(pk=PK):
    return TABLE.items.get((pk, "tick#path.cup"))


class Ticks(unittest.TestCase):
    def setUp(self):
        TABLE.items.clear()

    def test_two_devices_are_merged_field_by_field(self):
        send(steps={"a": OLD, "b": OLD})
        send(steps={"b": -(OLD + 5), "c": OLD + 1}, done=OLD + 9)
        self.assertEqual(tick()["steps"], {"a": OLD, "b": -(OLD + 5), "c": OLD + 1})
        self.assertEqual(tick()["done"], OLD + 9)
        # an older word about a step changes nothing
        send(steps={"b": OLD + 4}, done=-(OLD + 8))
        self.assertEqual((tick()["steps"]["b"], tick()["done"]), (-(OLD + 5), OLD + 9))

    def test_what_was_ticked_offline_long_ago_still_reaches_the_others(self):
        now = send()["now"]
        got = send(done=OLD)  # said years ago, sent now
        self.assertGreaterEqual(int(tick()["updated"]), now)
        self.assertEqual(got["changes"][0]["done"], OLD)
        self.assertEqual(len(send(since=now - 1)["changes"]), 1)

    def test_the_same_again_writes_nothing(self):
        send(done=OLD)
        was = dict(tick())
        send(done=OLD)
        self.assertEqual(tick(), was)

    def test_only_known_things_are_kept(self):
        send(done=True, steps={"a": "x", "B C": OLD, "ok": OLD, "no": None}, text="words", name="n")
        self.assertEqual(set(tick()), {"pk", "sk", "steps", "updated", "deleted"})
        self.assertEqual(tick()["steps"], {"ok": OLD})
        for bad in ("cup", "a.b.c", "A.b", ".x", "x.", "a" * 41 + ".b"):
            api.sync(PK, {"changes": [{"kind": "tick", "id": bad, "done": OLD}]})
        self.assertEqual(len(TABLE.items), 1)

    def test_nothing_is_said_in_the_far_future(self):
        got = send(done=OLD * 10, steps={"a": -OLD * 10})
        self.assertLessEqual(tick()["done"], got["now"] + 60_000)
        self.assertGreaterEqual(tick()["steps"]["a"], -got["now"] - 60_000)

    def test_at_most_so_many_steps(self):
        send(steps={f"s{i}": OLD + i for i in range(200)})
        self.assertEqual(len(tick()["steps"]), api.MAX_TICKS)
        self.assertIn("s199", tick()["steps"])

    def test_an_app_cannot_write_a_books_words(self):
        TABLE.items[(PK, "book#path")] = {"pk": PK, "sk": "book#path", "name": "Path", "updated": 5}
        res = json.loads(api.sync(PK, {"changes": [{"kind": "book", "id": "path", "name": "Mine", "updated": OLD}, {"kind": "quest", "id": "path.cup", "name": "x", "updated": OLD}]})["body"])
        self.assertEqual(res["accepted"], 0)
        self.assertEqual([(r["kind"], r["id"], r["name"]) for r in res["changes"]], [("book", "path", "Path")])
        self.assertEqual(len(TABLE.items), 1)

    def test_another_user_sees_nothing(self):
        send(done=OLD)
        self.assertEqual(send(pk="user#2")["changes"], [])


if __name__ == "__main__":
    unittest.main()
