/**
 * Reminder alerts (pure; unit-tested in alerts.test.ts): when a note's alert rings, which ones the phone keeps ready,
 * what the notification says, and "Tomorrow" from a notification. A note's alert (`alert`, lib/notes) rings
 *  - "day": on its day, at its clock time, or at 9:00 when it has none ("any time");
 *  - "1h": an hour before its clock time (the sheet offers it only with a clock time; without one it rings at 8:00);
 *  - "1d" / "1w": 1 or 7 days before, at the same time on the clock (9:00 without a time).
 * Days are counted with the calendar's own fields, so a day of 23 or 25 hours (daylight saving) is still one day.
 * All in the device's local time. The server's email (api/alerts.py) works the same out, in the account's time zone.
 * A repeating note's next one carries the alert along (lib/plan: spawnNext); only real notes ring, not the repeats to
 * come that Week and Month show.
 */
import { dates, STRINGS, type Lang } from "./i18n"
import { dayKey, firstLine, logged, shownAt, startOfDay, type Alert, type Note } from "./notes"

export const ALERTS: readonly Alert[] = ["day", "1h", "1d", "1w"]
/** an any-time note's "on the day": 9:00 in the morning */
export const MORNING_H = 9
const HOUR = 3600_000

/** the moment its alert rings, or null: no alert, no day, deleted or done */
export function alertAt(n: Note): number | null {
  const a = n.alert
  if (!a || !ALERTS.includes(a) || n.at == null || n.deleted || n.status === "done") return null
  const at = shownAt(n), d = new Date(at)
  const h = n.timed ? d.getHours() : MORNING_H, m = n.timed ? d.getMinutes() : 0
  const base = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime()
  if (a === "1h") return base - HOUR
  const back = a === "1d" ? 1 : a === "1w" ? 7 : 0
  return back ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, h, m).getTime() : base
}

/** an alert the phone keeps ready: its own key (the note and the moment), the note, and when */
export type Ring = { key: string; note: Note; at: number }
/** as many as are kept ready at once (Android allows a few hundred), and how far ahead */
export const RING_MAX = 50
export const RING_DAYS = 60

/** the alerts still to ring, the soonest first: after `now`, no further than RING_DAYS ahead, at most RING_MAX */
export function upcoming(notes: readonly Note[], now: number): Ring[] {
  const until = now + RING_DAYS * 24 * HOUR, out: Ring[] = []
  for (const n of notes) {
    const at = alertAt(n)
    if (at != null && at > now && at <= until) out.push({ key: `${n.id}@${at}`, note: n, at })
  }
  return out.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key)).slice(0, RING_MAX)
}

/** what is still to ring, in one line: the same list gives the same line (then nothing has to be set again) */
export const ringsKey = (rings: readonly Ring[], lang: Lang): string =>
  lang + "|" + rings.map((r) => `${r.key}:${r.note.body.length}:${firstLine(r.note.body)}:${r.note.repeat ? JSON.stringify(r.note.repeat) : ""}`).join("\n")

/** is the note itself on the day the alert rings, or still ahead of it? (on its day there is "Tomorrow" to put it off) */
export const onItsDay = (r: Pick<Ring, "note" | "at">): boolean => dayKey(shownAt(r.note)) <= dayKey(r.at)

/** what a notification says: the note's first line, and when it is (from the moment it rings), and how it repeats.
 *  "Due today · repeats every 3 months", "Today at 10:30", "Tomorrow at 08:15", "Tue 22 Dec · in 7 days" */
export function ringText(n: Note, at: number, lang: Lang): { title: string; body: string } {
  const a = STRINGS[lang].alert, when = shownAt(n)
  const days = Math.round((startOfDay(when) - startOfDay(at)) / (24 * HOUR))
  const time = n.timed ? hm(when) : null
  const day = days <= 0 ? (time ? a.todayAt(time) : a.dueToday)
    : days === 1 ? (time ? a.tomorrowAt(time) : a.tomorrow)
    : `${time ? a.onAt(dates.dayBar(lang, when, false), time) : dates.dayBar(lang, when, false)} · ${a.inDays(days)}`
  const rep = n.repeat ? ` · ${a.repeats(STRINGS[lang].repeatLine(n.repeat))}` : ""
  return { title: firstLine(n.body).trim() || a.untitled, body: day + rep }
}
const hm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` }

/** the sheet's line under ALERT: when it will ring ("Mon 21 Dec, 09:00"); null when that has passed */
export function ringsOn(n: Note, now: number, lang: Lang): string | null {
  const at = alertAt({ ...n, status: undefined })
  if (at == null || at <= now) return null
  return `${dates.dayBar(lang, at, dayKey(at) === dayKey(now))}, ${hm(at)}`
}

/** "Tomorrow" on a notification: the note stands on the day after `now`, at the same clock time (or any time on it).
 *  The move goes into its log, as a move to today does. One that stands there already is returned as it is */
export function toTomorrow(n: Note, now: number): Note {
  const d = new Date(now), from = shownAt(n), f = new Date(from)
  const at = n.timed ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, f.getHours(), f.getMinutes()).getTime() : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
  if (dayKey(at) === dayKey(from)) return n
  return { ...n, at, log: logged(n.log, { t: now, k: "move", from }), updated: now }
}

/** what a notification carries, so its buttons know the note (and its day, if the note is not on this device yet) */
export type RingData = { id: string; day: string; at: number }
export const ringData = (r: Ring): RingData => ({ id: r.note.id, day: dayKey(shownAt(r.note)), at: r.at })
export function readRingData(v: unknown): RingData | null {
  const o = v as Partial<RingData> | null
  return o && typeof o.id === "string" && typeof o.day === "string" && typeof o.at === "number" ? { id: o.id, day: o.day, at: o.at } : null
}
