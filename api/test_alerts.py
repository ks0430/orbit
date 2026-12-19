"""Tests for the reminder emails (api/alerts.py) and what the API keeps of an alert (plain unittest, no AWS):
`python3 -m unittest discover -s api`. A pretend account: an in-memory table, user pool and SES stand in for AWS.
"""
import datetime as dt
import os
import sys
import types
import unittest
from unittest import mock
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
MEL = ZoneInfo("Australia/Melbourne")


def ms(y, m, d, h=0, mi=0, z=MEL):
    return int(dt.datetime(y, m, d, h, mi, tzinfo=z).timestamp() * 1000)


def hm(t, z=MEL):
    return dt.datetime.fromtimestamp(t / 1000, z).strftime("%Y-%m-%d %H:%M")


class _Failed(Exception):
    pass


class _Table:
    def __init__(self):
        self.items = {}
        self.meta = types.SimpleNamespace(client=types.SimpleNamespace(exceptions=types.SimpleNamespace(ConditionalCheckFailedException=_Failed)))

    def put_item(self, Item, ConditionExpression=None, **kw):
        k = (Item["pk"], Item["sk"])
        if ConditionExpression == "attribute_not_exists(pk)" and k in self.items:
            raise _Failed()
        self.items[k] = dict(Item)

    def get_item(self, Key):
        i = self.items.get((Key["pk"], Key["sk"]))
        return {"Item": dict(i)} if i else {}

    def delete_item(self, Key):
        self.items.pop((Key["pk"], Key["sk"]), None)

    def scan(self, **kw):
        assert kw["ExpressionAttributeNames"]["#a"] == "alert"
        return {"Items": [dict(i) for (p, s), i in sorted(self.items.items()) if s.startswith("note#") and "alert" in i]}


class _Users:
    def __init__(self):
        self.users = {}

    def list_users(self, UserPoolId, Filter, Limit):
        sub = Filter.split('"')[1]
        u = self.users.get(sub)
        return {"Users": [{"Attributes": [{"Name": "email", "Value": u}, {"Name": "email_verified", "Value": "true"}]}] if u else []}


class _Ses:
    def __init__(self):
        self.verified, self.sent, self.fail = set(), [], False

    def get_identity_verification_attributes(self, Identities):
        return {"VerificationAttributes": {i: {"VerificationStatus": "Success" if i in self.verified else "Pending"} for i in Identities}}

    def send_email(self, **kw):
        if self.fail:
            raise RuntimeError("ses down")
        self.sent.append(kw)


def _load():
    table, users, ses = _Table(), _Users(), _Ses()
    boto3 = types.ModuleType("boto3")
    boto3.resource = lambda name, **kw: types.SimpleNamespace(Table=lambda n: table)
    boto3.client = lambda name, **kw: {"cognito-idp": users, "ses": ses}[name]
    with mock.patch.dict(sys.modules, {"boto3": boto3}), mock.patch.dict(os.environ, {"SITE": "https://orbit.example", "POOL_ID": "pool"}):
        sys.modules.pop("alerts", None)
        sys.path.insert(0, HERE)
        try:
            import alerts
        finally:
            sys.path.remove(HERE)
            sys.modules.pop("alerts", None)
    alerts._AWS.clear()
    return alerts, table, users, ses


class RingAt(unittest.TestCase):
    def setUp(self):
        self.a = _load()[0]

    def test_any_time(self):
        n = {"at": ms(2026, 12, 22), "alert": "day"}
        self.assertEqual(hm(self.a.ring_at(n)), "2026-12-22 09:00")
        self.assertEqual(hm(self.a.ring_at({**n, "alert": "1d"})), "2026-12-21 09:00")
        self.assertEqual(hm(self.a.ring_at({**n, "alert": "1w"})), "2026-12-15 09:00")
        self.assertEqual(hm(self.a.ring_at({**n, "alert": "1h"})), "2026-12-22 08:00")

    def test_timed(self):
        n = {"at": ms(2026, 12, 16, 10, 30), "timed": True, "alert": "day"}
        self.assertEqual(hm(self.a.ring_at(n)), "2026-12-16 10:30")
        self.assertEqual(hm(self.a.ring_at({**n, "alert": "1h"})), "2026-12-16 09:30")
        self.assertEqual(hm(self.a.ring_at({**n, "alert": "1d"})), "2026-12-15 10:30")
        self.assertEqual(hm(self.a.ring_at({**n, "alert": "1w"})), "2026-12-09 10:30")

    def test_none(self):
        self.assertIsNone(self.a.ring_at({"at": ms(2026, 12, 22)}))
        self.assertIsNone(self.a.ring_at({"alert": "day"}))
        self.assertIsNone(self.a.ring_at({"at": ms(2026, 12, 22), "alert": "day", "status": "done"}))
        self.assertIsNone(self.a.ring_at({"at": ms(2026, 12, 22), "alert": "day", "deleted": True}))
        self.assertIsNone(self.a.ring_at({"at": ms(2026, 12, 22), "alert": "soon"}))

    def test_daylight_saving_melbourne(self):
        fwd = {"at": ms(2026, 10, 4, 10), "timed": True, "alert": "1d"}
        self.assertEqual(hm(self.a.ring_at(fwd)), "2026-10-03 10:00")
        self.assertEqual((fwd["at"] - self.a.ring_at(fwd)) / 3600000, 23)
        back = {"at": ms(2027, 4, 4, 10), "timed": True, "alert": "1d"}
        self.assertEqual((back["at"] - self.a.ring_at(back)) / 3600000, 25)
        self.assertEqual(hm(self.a.ring_at({"at": ms(2026, 10, 8), "alert": "1w"})), "2026-10-01 09:00")

    def test_the_accounts_own_zone(self):
        ldn = ZoneInfo("Europe/London")
        n = {"at": ms(2026, 12, 22, z=ldn), "alert": "day"}
        self.assertEqual(hm(self.a.ring_at(n, "Europe/London"), ldn), "2026-12-22 09:00")
        self.assertEqual(hm(self.a.ring_at(n, "Not/AZone")), hm(self.a.ring_at(n, "Australia/Melbourne")))

    def test_due_window(self):
        now = ms(2026, 12, 22, 9, 10)
        notes = [{"id": "a", "at": ms(2026, 12, 22), "alert": "day"},  # 9:00: due
                 {"id": "b", "at": ms(2026, 12, 22, 9, 30), "timed": True, "alert": "day"},  # later
                 {"id": "c", "at": ms(2026, 12, 22, 4), "timed": True, "alert": "day"},  # rang over 3 hours ago
                 {"id": "d", "at": ms(2026, 12, 23), "alert": "1d"}]  # 22 Dec 9:00: due
        self.assertEqual([n["id"] for n, _ in self.a.due(notes, now)], ["a", "d"])


class Words(unittest.TestCase):
    def setUp(self):
        self.a = _load()[0]

    def test_first_line(self):
        self.assertEqual(self.a.first_line("\n## Water bill #home #bills\nmore"), "Water bill")
        self.assertEqual(self.a.first_line("- [ ] **Call** https://x.y the cabin"), "Call the cabin")
        self.assertEqual(self.a.first_line("  \n"), "")

    def test_when_lines(self):
        water = {"at": ms(2026, 12, 22), "alert": "day", "repeat": {"every": "quarter"}}
        self.assertEqual(self.a.when_line(water, ms(2026, 12, 22, 9), "Australia/Melbourne", "en"), "Due today · repeats every 3 months")
        self.assertEqual(self.a.when_line(water, ms(2026, 12, 22, 9), "Australia/Melbourne", "zh"), "今天到期 · 每 3 个月重复")
        blood = {"at": ms(2026, 12, 30, 8, 15), "timed": True, "alert": "1d"}
        self.assertEqual(self.a.when_line(blood, ms(2026, 12, 29, 8, 15), "Australia/Melbourne", "en"), "Tomorrow at 08:15")
        self.assertEqual(self.a.when_line(blood, ms(2026, 12, 23, 8, 15), "Australia/Melbourne", "en"), "Wed 30 Dec at 08:15 · in 7 days")
        self.assertEqual(self.a.when_line({**blood, "repeat": {"every": "week", "n": 2}}, ms(2026, 12, 30, 7, 15), "Australia/Melbourne", "en"),
                         "Today at 08:15 · repeats every 2 weeks")

    def test_email(self):
        subject, text, body = self.a.email_for({"body": "Water <bill> & gas", "at": ms(2026, 12, 22), "alert": "day"}, ms(2026, 12, 22, 9))
        self.assertEqual(subject, "Reminder: Water <bill> & gas")
        self.assertIn("https://orbit.example/?date=2026-12-22", text)
        self.assertIn("Water &lt;bill&gt; &amp; gas", body)
        self.assertNotIn("<bill>", body)
        self.assertIn('href="https://orbit.example/?date=2026-12-22"', body)


class Run(unittest.TestCase):
    """the job, for a pretend account"""

    def setUp(self):
        self.a, self.t, self.users, self.ses = _load()
        self.pk = "user#sub-1"
        self.users.users["sub-1"] = "someone@example.com"
        self.ses.verified.add("someone@example.com")
        self.note("w", body="Water bill", at=ms(2026, 12, 22), alert="day")
        self.note("x", body="Later", at=ms(2026, 12, 22, 15), timed=True, alert="day")
        self.note("y", body="No alert", at=ms(2026, 12, 22))
        self.now = ms(2026, 12, 22, 9, 5)

    def note(self, id_, **kw):
        self.t.items[(self.pk, f"note#{id_}")] = {"pk": self.pk, "sk": f"note#{id_}", "updated": 1, **kw}

    def run_at(self, now, **ev):
        with mock.patch.object(self.a.time, "time", return_value=now / 1000):
            return self.a.handler(ev, None)

    def test_sends_once(self):
        r = self.run_at(self.now)
        self.assertEqual((r["due"], r["sent"]), (1, 1))
        m = self.ses.sent[0]
        self.assertEqual(m["Destination"], {"ToAddresses": ["someone@example.com"]})
        self.assertEqual(m["Source"], "Orbit <someone@example.com>")
        self.assertEqual(m["Message"]["Subject"]["Data"], "Reminder: Water bill")
        self.assertIn((self.pk, f"sent#w#{ms(2026, 12, 22, 9)}"), self.t.items)
        # the next run (15 minutes on) finds it again, and sends nothing
        r = self.run_at(self.now + 15 * 60000)
        self.assertEqual((r["due"], r["sent"]), (1, 0))
        self.assertEqual(len(self.ses.sent), 1)

    def test_a_failed_send_is_tried_again(self):
        self.ses.fail = True
        r = self.run_at(self.now)
        self.assertEqual((r["sent"], r["failed"]), (0, 1))
        self.assertNotIn((self.pk, f"sent#w#{ms(2026, 12, 22, 9)}"), self.t.items)
        self.ses.fail = False
        self.assertEqual(self.run_at(self.now + 15 * 60000)["sent"], 1)

    def test_switched_off_unverified_or_done(self):
        self.t.items[(self.pk, "settings")] = {"pk": self.pk, "sk": "settings", "emailAlerts": False}
        self.assertEqual(self.run_at(self.now)["skipped"], 1)
        del self.t.items[(self.pk, "settings")]
        self.ses.verified.clear()
        self.assertEqual(self.run_at(self.now)["skipped"], 1)
        self.ses.verified.add("someone@example.com")
        self.note("w", body="Water bill", at=ms(2026, 12, 22), alert="day", status="done")
        self.assertEqual(self.run_at(self.now)["due"], 0)
        self.assertEqual(self.ses.sent, [])

    def test_language_and_zone_from_settings(self):
        self.t.items[(self.pk, "settings")] = {"pk": self.pk, "sk": "settings", "lang": "zh", "tz": "Australia/Melbourne"}
        self.run_at(self.now)
        self.assertEqual(self.ses.sent[0]["Message"]["Subject"]["Data"], "提醒：Water bill")

    def test_dry_run_sends_and_records_nothing(self):
        r = self.a.handler({"dryRun": True, "now": self.now}, None)
        self.assertEqual(r["due"], 1)
        self.assertEqual([p["note"] for p in r["plan"]], ["w"])
        self.assertEqual(self.ses.sent, [])
        self.assertFalse(any(k[1].startswith("sent#") for k in self.t.items))


if __name__ == "__main__":
    unittest.main()


class ApiKeepsTheAlert(unittest.TestCase):
    """lambda_function: the note field `alert` and the /settings route"""

    def setUp(self):
        import test_lambda_plan
        self.api, self.table = test_lambda_plan._load()
        self.note = {"kind": "note", "id": "a", "body": "Water bill", "created": 1000, "updated": 2000}

    def test_alert_is_kept_with_a_day(self):
        for a in ("day", "1h", "1d", "1w"):
            self.assertEqual(self.api._clean("note", {**self.note, "at": 5000, "alert": a})["alert"], a)
        for bad in (None, "", "2h", "DAY", 1, True, ["day"], {"a": 1}):
            self.assertNotIn("alert", self.api._clean("note", {**self.note, "at": 5000, "alert": bad}), bad)
        self.assertNotIn("alert", self.api._clean("note", {**self.note, "alert": "day"}))  # no day, no alert

    def test_sync_round_trip(self):
        r = self.api.sync("user#s", {"since": 0, "changes": [{**self.note, "at": 5000, "timed": True, "alert": "1h"}]})
        self.assertEqual(r["statusCode"], 200)
        self.assertEqual(self.table.items[("user#s", "note#a")]["alert"], "1h")

    def test_settings(self):
        import json
        self.table.get_item = lambda Key: {"Item": dict(self.table.items[(Key["pk"], Key["sk"])])} if (Key["pk"], Key["sk"]) in self.table.items else {}
        orig = self.table.put_item
        self.table.put_item = lambda Item, **kw: self.table.items.__setitem__((Item["pk"], Item["sk"]), dict(Item)) if not kw else orig(Item, **kw)
        got = json.loads(self.api.settings("user#s", {"username": "u"})["body"])
        self.assertEqual((got["emailAlerts"], got["tz"], got["lang"]), (True, "Australia/Melbourne", "en"))
        self.assertIn(got["email"], ("unknown", "none"))  # no user pool here
        got = json.loads(self.api.settings("user#s", {"username": "u"}, {"emailAlerts": False, "tz": "Europe/London", "lang": "zh"})["body"])
        self.assertEqual((got["emailAlerts"], got["tz"], got["lang"]), (False, "Europe/London", "zh"))
        # what is not a setting is left out
        got = json.loads(self.api.settings("user#s", {"username": "u"}, {"emailAlerts": "no", "tz": "../../etc", "lang": "fr", "x": 1})["body"])
        self.assertEqual((got["emailAlerts"], got["tz"], got["lang"]), (False, "Europe/London", "zh"))
        self.assertEqual(set(self.table.items[("user#s", "settings")]) - {"pk", "sk", "updated"}, {"emailAlerts", "tz", "lang"})
        # settings are no notes: sync does not hand them out
        r = json.loads(self.api.sync("user#s", {"since": 0, "changes": []})["body"])
        self.assertEqual(r["changes"], [])
