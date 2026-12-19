"""Orbit reminder emails: the dependable fallback to the phone's own notification (it works with no app installed).

EventBridge Scheduler runs this Lambda (`orbit-alerts`, infra/alerts.sh) every 15 minutes. It finds the notes whose alert
rang in the last WINDOW and sends one short email for each, to the account's own sign-in address (read from the user
pool each time, never stored), from SENDER or that same address. Each email that goes out is recorded first
(sk="sent#<note id>#<ms>", a conditional write), so one alert never goes twice, also when two runs overlap; when sending
fails the record is taken back and the next run tries again (while the alert is still inside WINDOW).

When an alert rings is worked out as in the app (src/lib/alerts.ts), in the account's time zone (settings.tz, which the
app sends; Melbourne until it has):
  "day": on the note's day, at its clock time, or at 9:00 when it has none; "1h": an hour before;
  "1d" / "1w": 1 or 7 days before, at the same time on the clock. Days are counted on the calendar (daylight saving).
Nothing is sent for a note that is done or deleted, when the account turned "Email me reminders" off, or while SES cannot
write to the address yet (in the SES sandbox the address has to be confirmed once).

The event may be {"dryRun": true, "now": ms}: then it only says what it would send (nothing is sent or recorded).
"""
import datetime as dt
import html
import os
import re
import time
from zoneinfo import ZoneInfo

import boto3

REGION = os.environ.get("AWS_REGION", "ap-southeast-2")
TABLE_NAME = os.environ.get("TABLE", "orbit")
POOL_ID = os.environ.get("POOL_ID", "")
SITE = os.environ.get("SITE", "").rstrip("/")
SENDER = os.environ.get("SENDER", "")
DEFAULT_TZ = "Australia/Melbourne"
ALERTS = {"day": 0, "1h": 0, "1d": 1, "1w": 7}
MORNING = 9
HOUR = 3600_000
WINDOW = 3 * HOUR  # an alert that rang longer ago than this is not sent any more (a run that failed for hours)

_AWS = {}


def _client(name):
    if name not in _AWS:
        _AWS[name] = boto3.client(name, region_name=REGION)
    return _AWS[name]


def _table():
    if "table" not in _AWS:
        _AWS["table"] = boto3.resource("dynamodb", region_name=REGION).Table(TABLE_NAME)
    return _AWS["table"]


def _zone(tz):
    try:
        return ZoneInfo(tz or DEFAULT_TZ)
    except Exception:
        return ZoneInfo(DEFAULT_TZ)


def _ms(d):
    return int(d.timestamp() * 1000)


def ring_at(note, tz=DEFAULT_TZ):
    """the moment (ms) a note's alert rings, or None: no alert, no day, done or deleted"""
    alert, at = note.get("alert"), note.get("at")
    if alert not in ALERTS or at is None or note.get("deleted") or note.get("status") == "done":
        return None
    z = _zone(tz)
    d = dt.datetime.fromtimestamp(int(at) / 1000, z)
    timed = note.get("timed") is True
    h, m = (d.hour, d.minute) if timed else (MORNING, 0)
    if alert == "1h":
        return (int(at) if timed else _ms(dt.datetime(d.year, d.month, d.day, MORNING, 0, tzinfo=z))) - HOUR
    day = d.date() - dt.timedelta(days=ALERTS[alert])
    return _ms(dt.datetime(day.year, day.month, day.day, h, m, tzinfo=z))


def due(notes, now, tz=DEFAULT_TZ):
    """(note, ring) for each alert that rang in (now - WINDOW, now], the earliest first"""
    out = []
    for n in notes:
        r = ring_at(n, tz)
        if r is not None and now - WINDOW < r <= now:
            out.append((n, r))
    return sorted(out, key=lambda x: (x[1], str(x[0].get("id"))))


# ---- the words ----
_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
_WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
_WD_ZH = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
_WORDS = {
    "en": {"today": "Due today", "todayAt": "Today at {t}", "tomorrow": "Due tomorrow", "tomorrowAt": "Tomorrow at {t}",
           "onAt": "{d} at {t}", "inDays": "in {n} days", "repeats": "repeats {r}", "untitled": "Reminder",
           "subject": "Reminder: {title}", "open": "Open in Orbit",
           "why": "You get this because a note in Orbit has an alert. To stop these emails, turn off “Email me reminders” in a note’s Date & repeat."},
    "zh": {"today": "今天到期", "todayAt": "今天 {t}", "tomorrow": "明天到期", "tomorrowAt": "明天 {t}",
           "onAt": "{d} {t}", "inDays": "{n} 天后", "repeats": "{r}重复", "untitled": "提醒",
           "subject": "提醒：{title}", "open": "在 Orbit 中打开",
           "why": "Orbit 里有一条笔记设了提醒，所以你收到这封邮件。不想再收到的话，在笔记的“日期与重复”里关闭“用邮件提醒我”。"},
}


def _day(lang, d):
    return f"{d.month}月{d.day}日 {_WD_ZH[d.weekday()]}" if lang == "zh" else f"{_WD[d.weekday()]} {d.day} {_MONTHS[d.month - 1]}"


def repeat_line(r, lang):
    """"every 3 months", "weekly" / "每 3 个月", "每周" """
    if not isinstance(r, dict) or r.get("every") not in ("day", "week", "month", "quarter", "year"):
        return ""
    n = int(r.get("n") or 1) if int(r.get("n") or 1) > 1 else 1
    e = r["every"]
    if lang == "zh":
        if e == "quarter":
            return f"每 {3 * n} 个月"
        return {"day": "每天", "week": "每周", "month": "每月", "year": "每年"}[e] if n == 1 else f"每 {n} " + {"day": "天", "week": "周", "month": "个月", "year": "年"}[e]
    if e == "quarter":
        return f"every {3 * n} months"
    return {"day": "daily", "week": "weekly", "month": "monthly", "year": "yearly"}[e] if n == 1 else f"every {n} {e}s"


_URL = re.compile(r"https?://\S+")
_MARK = re.compile(r"^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s*)")
_TRAIL_TAGS = re.compile(r"(\s+#[^\s#]+)+\s*$")


def first_line(body):
    """the note's first line with words, without list / heading marks, links, bold marks or the tags at its end"""
    for line in str(body or "").split("\n"):
        s = _URL.sub("", _MARK.sub("", line)).replace("**", "").replace("`", "")
        s = re.sub(r"\s+", " ", _TRAIL_TAGS.sub("", s)).strip()
        if s:
            return s[:120]
    return ""


def when_line(note, ring, tz, lang):
    """"Due today · repeats every 3 months", "Tomorrow at 08:15", "Wed 30 Dec at 08:15 · in 7 days" """
    w, z = _WORDS[lang], _zone(tz)
    at = dt.datetime.fromtimestamp(int(note["at"]) / 1000, z)
    rd = dt.datetime.fromtimestamp(ring / 1000, z)
    days = (at.date() - rd.date()).days
    t = f"{at.hour:02d}:{at.minute:02d}" if note.get("timed") is True else None
    if days <= 0:
        line = w["todayAt"].format(t=t) if t else w["today"]
    elif days == 1:
        line = w["tomorrowAt"].format(t=t) if t else w["tomorrow"]
    else:
        line = (w["onAt"].format(d=_day(lang, at), t=t) if t else _day(lang, at)) + " · " + w["inDays"].format(n=days)
    rep = repeat_line(note.get("repeat"), lang)
    return line + (" · " + w["repeats"].format(r=rep) if rep else "")


def email_for(note, ring, tz=DEFAULT_TZ, lang="en", site=SITE):
    """(subject, text, html) of one reminder: the note's first line, when it is, and a link to its day"""
    lang = lang if lang in _WORDS else "en"
    w = _WORDS[lang]
    title = first_line(note.get("body")) or w["untitled"]
    when = when_line(note, ring, tz, lang)
    day = dt.datetime.fromtimestamp(int(note["at"]) / 1000, _zone(tz)).strftime("%Y-%m-%d")
    link = f"{site}/?date={day}" if site else ""
    subject = w["subject"].format(title=title)
    text = f"{title}\n{when}\n" + (f"\n{w['open']}: {link}\n" if link else "") + f"\n{w['why']}\n"
    e = html.escape
    button = (f'<p style="margin:22px 0 0"><a href="{e(link)}" style="display:inline-block;background:#1B1D21;color:#fff;'
              f'text-decoration:none;border-radius:20px;padding:10px 20px;font-weight:500">{e(w["open"])}</a></p>') if link else ""
    body = (f'<!doctype html><html><body style="margin:0;background:#F3F4F6;padding:28px 12px;font-family:Inter,-apple-system,'
            f'Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1B1D21">'
            f'<div style="max-width:460px;margin:0 auto;background:#fff;border-radius:20px;padding:26px 26px 22px">'
            f'<div style="font-size:12px;letter-spacing:.08em;color:#6B7280">ORBIT · 念环</div>'
            f'<div style="font-size:20px;font-weight:600;margin-top:14px;line-height:1.3">{e(title)}</div>'
            f'<div style="font-size:15px;color:#4B5563;margin-top:6px">{e(when)}</div>{button}</div>'
            f'<p style="max-width:460px;margin:14px auto 0;font-size:12px;line-height:1.5;color:#9CA3AF">{e(w["why"])}</p>'
            f'</body></html>')
    return subject, text, body


# ---- the run ----
def _scan_alert_notes():
    """every note that has an alert: {pk: [note, ...]} (only the fields needed)"""
    names = {"#a": "alert", "#b": "body", "#at": "at", "#t": "timed", "#s": "status", "#d": "deleted", "#r": "repeat"}
    kw = {"FilterExpression": "attribute_exists(#a) AND begins_with(sk, :n)", "ExpressionAttributeNames": names,
          "ExpressionAttributeValues": {":n": "note#"}, "ProjectionExpression": "pk, sk, #a, #b, #at, #t, #s, #d, #r"}
    out = {}
    while True:
        r = _table().scan(**kw)
        for i in r.get("Items", []):
            n = dict(i)
            n["id"] = n["sk"][5:]
            out.setdefault(n["pk"], []).append(n)
        if "LastEvaluatedKey" not in r:
            return out
        kw["ExclusiveStartKey"] = r["LastEvaluatedKey"]


def _email_of(sub):
    """the account's own address (verified with the user pool), or None"""
    r = _client("cognito-idp").list_users(UserPoolId=POOL_ID, Filter=f'sub = "{sub}"', Limit=1)
    for u in r.get("Users", []):
        attrs = {a["Name"]: a["Value"] for a in u.get("Attributes", [])}
        if attrs.get("email") and attrs.get("email_verified", "true") != "false":
            return attrs["email"]
    return None


def _can_send(email):
    a = _client("ses").get_identity_verification_attributes(Identities=[email])["VerificationAttributes"].get(email)
    return (a or {}).get("VerificationStatus") == "Success"


def _claim(pk, key, now):
    """record the email before it goes: False = it went already (or another run is sending it)"""
    t = _table()
    try:
        t.put_item(Item={"pk": pk, "sk": key, "sent": now}, ConditionExpression="attribute_not_exists(pk)")
        return True
    except t.meta.client.exceptions.ConditionalCheckFailedException:
        return False


def handler(event, context):
    event = event if isinstance(event, dict) else {}
    dry = event.get("dryRun") is True
    now = int(event["now"]) if dry and isinstance(event.get("now"), (int, float)) else int(time.time() * 1000)
    found = sent = skipped = failed = 0
    plan = []
    for pk, notes in _scan_alert_notes().items():
        sub = pk[5:] if pk.startswith("user#") else None
        settings = _table().get_item(Key={"pk": pk, "sk": "settings"}).get("Item") or {}
        tz, lang = settings.get("tz") or DEFAULT_TZ, settings.get("lang") or "en"
        ready = due(notes, now, tz)
        found += len(ready)
        if not ready or not sub:
            continue
        if settings.get("emailAlerts") is False:
            skipped += len(ready)
            continue
        if dry:
            plan += [{"user": sub[:8], "note": n["id"], "ring": r} for n, r in ready]
            continue
        email = _email_of(sub)
        if not email or not _can_send(email):
            skipped += len(ready)
            print(f"alerts: {sub[:8]}… {len(ready)} due, the address cannot be written to yet")
            continue
        for n, r in ready:
            key = f"sent#{n['id']}#{r}"
            if not _claim(pk, key, now):
                continue
            subject, text, body = email_for(n, r, tz, lang)
            try:
                _client("ses").send_email(
                    Source=f"Orbit <{SENDER or email}>", Destination={"ToAddresses": [email]},
                    Message={"Subject": {"Data": subject, "Charset": "UTF-8"},
                             "Body": {"Text": {"Data": text, "Charset": "UTF-8"}, "Html": {"Data": body, "Charset": "UTF-8"}}})
                sent += 1
            except Exception as e:
                failed += 1
                print("alerts: send failed", type(e).__name__)
                _table().delete_item(Key={"pk": pk, "sk": key})  # the next run tries again
    out = {"now": now, "due": found, "sent": sent, "skipped": skipped, "failed": failed}
    if dry:
        out["plan"] = plan
    print("alerts:", {k: v for k, v in out.items() if k != "plan"})
    return out
