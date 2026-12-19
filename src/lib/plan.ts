/**
 * Planning ahead (pure; unit-tested in plan.test.ts): a note on a day to come, a clock time, a repeat, the star, and what
 * the All page lists. A note's place stays `at` (ms, lib/notes): one placed on a day without a clock time stands at that
 * day's local start ("any time"), `timed` says the clock time was chosen, `repeat` that it comes again.
 * Of a repeating note only the next one is a real note; the ones after it are worked out from the rule when they are
 * shown (`ghosts`): never stored, never counted, never synced. All dates are in the device's local time, and every step
 * is made with the calendar's own fields, so a day of 23 or 25 hours (daylight saving) is still one day.
 */
import { anyTime, dayKey, hhmm, shownAt, startOfDay, type Alert, type Note, type Repeat } from "./notes"

// ---- the rule ----
export type RepeatKind = "never" | "week" | "month" | "quarter" | "year" | "other"
export type Unit = "day" | "week" | "month"
export const UNITS: readonly Unit[] = ["day", "week", "month"]
const MAX_N = 99

/** a rule as it is kept: only what is known, `n` from 2 up, whole numbers */
export function cleanRepeat(r: Repeat | null | undefined): Repeat | undefined {
  if (!r || !["day", "week", "month", "quarter", "year"].includes(r.every)) return undefined
  const n = Math.floor(Number(r.n)), d = Math.floor(Number(r.d))
  return { every: r.every, ...(n >= 2 && n <= MAX_N ? { n } : {}), ...(d >= 29 && d <= 31 && r.every !== "day" && r.every !== "week" ? { d } : {}) }
}

/** the rule for a note on `at`: a monthly, quarterly or yearly one on the 29th, 30th or 31st keeps that day (`d`), so a
 *  short month takes its last day and the months after it the 31st again */
export function repeatFrom(r: Repeat | undefined, at: number): Repeat | undefined {
  const c = cleanRepeat(r)
  if (!c) return undefined
  const { d: _old, ...rule } = c
  const day = new Date(at).getDate()
  return rule.every !== "day" && rule.every !== "week" && day >= 29 ? { ...rule, d: day } : rule
}

/** which of the sheet's choices a rule is: one of the four plain ones, or "Other…" (every n days / weeks / months) */
export function repeatKind(r: Repeat | undefined): RepeatKind {
  if (!r) return "never"
  if (r.n && r.n > 1) return "other"
  return r.every === "day" ? "other" : r.every
}
/** "Other…": every `n` days, weeks or months (a quarter is 3 months, a year 12) */
export function otherOf(r: Repeat | undefined): { n: number; unit: Unit } {
  if (!r) return { n: 2, unit: "week" }
  const n = r.n && r.n > 1 ? r.n : 1
  return r.every === "quarter" ? { n: 3 * n, unit: "month" } : r.every === "year" ? { n: 12 * n, unit: "month" } : { n, unit: r.every }
}
export const otherRepeat = (n: number, unit: Unit): Repeat => {
  const k = Math.max(1, Math.min(MAX_N, Math.floor(n) || 1))
  return k > 1 ? { every: unit, n: k } : { every: unit }
}

/** the next date after `at` by the rule. A day and a week count days; a month, a quarter and a year count months and
 *  keep the day of the month (`d`, or the day of `at`), the last day where a month is shorter: 31 Jan → 28 Feb → 31 Mar.
 *  Without a clock time it is the start of that day; with one, the same time on the clock */
export function nextAt(at: number, r: Repeat, timed?: boolean): number {
  const d = new Date(at), n = r.n && r.n > 1 ? Math.floor(r.n) : 1
  const h = timed ? d.getHours() : 0, m = timed ? d.getMinutes() : 0
  if (r.every === "day" || r.every === "week") return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (r.every === "week" ? 7 * n : n), h, m).getTime()
  const month = d.getMonth() + (r.every === "month" ? n : r.every === "quarter" ? 3 * n : 12 * n)
  const want = r.d && r.d >= 29 ? r.d : d.getDate(), last = new Date(d.getFullYear(), month + 1, 0).getDate()
  return new Date(d.getFullYear(), month, Math.min(want, last), h, m).getTime()
}

// ---- a note's date, time and repeat ----
/** what the "Date & repeat" sheet sets: the day, a clock time (minutes after midnight; none = any time), a rule and when
 *  a reminder rings (lib/alerts) */
export type Plan = { day: number; time?: number; repeat?: Repeat; alert?: Alert }
/** an alert as it is kept: one of the four; "1 hour before" only with a clock time (without one it rings on the day) */
export function planAlert(a: Alert | undefined, timed: boolean): Alert | undefined {
  if (a !== "day" && a !== "1h" && a !== "1d" && a !== "1w") return undefined
  return a === "1h" && !timed ? "day" : a
}

/** has the note been given a date: a day without a time, a clock time, or a repeat? */
export const isPlanned = (n: Note): boolean => anyTime(n) || !!n.timed || !!n.repeat

/** what the sheet opens with: the note's day, its time if one was set, its rule */
export function planOf(n: Note): Plan {
  const at = shownAt(n), d = new Date(at)
  return { day: startOfDay(at), ...(n.timed ? { time: d.getHours() * 60 + d.getMinutes() } : {}), ...(n.repeat ? { repeat: n.repeat } : {}), ...(n.alert ? { alert: n.alert } : {}) }
}

/** the moment a plan stands at: the day's start, or its clock time */
export function planAt(p: Plan): number {
  if (p.time == null) return startOfDay(p.day)
  const d = new Date(p.day)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(p.time / 60), p.time % 60).getTime()
}

/** the note with this date, time and repeat. Without a status it becomes a to-do, so it can be ticked. Its log is left
 *  alone: a date that is set is a plan, not a move (nothing stays behind on the day it leaves) */
export function withPlan(n: Note, p: Plan, t: number): Note {
  const { timed: _t, repeat: _r, alert: _a, ...rest } = n
  const at = planAt(p), repeat = repeatFrom(p.repeat, at), alert = planAlert(p.alert, p.time != null)
  return { ...rest, at, ...(p.time != null ? { timed: true as const } : {}), ...(repeat ? { repeat } : {}), ...(alert ? { alert } : {}), status: n.status ?? "todo", updated: t }
}

/** "Remove": no time, no repeat and no alert any more, and the note goes back to where it was written. One that was moved by
 *  hand (its log says so) stays where it stands */
export function withoutPlan(n: Note, t: number): Note {
  const { timed: _t, repeat: _r, alert: _a, at, ...rest } = n
  const moved = at != null && !!n.log?.some((e) => e.k === "move")
  return { ...rest, ...(moved ? { at } : {}), updated: t }
}

/** the star on or off */
export function withStar(n: Note, on: boolean, t: number): Note {
  const { star: _s, ...rest } = n
  return { ...rest, ...(on ? { star: true as const } : {}), updated: t }
}

/** a note written for a day to come: it stands at that day's start, any time */
export const onDay = (n: Note, day: number): Note => ({ ...n, at: startOfDay(day) })

/** the time beside a note: its clock time, or a dash when it has none */
export const clock = (n: Note): string => (anyTime(n) ? "—" : hhmm(shownAt(n)))

// ---- done → the next one ----
const pad = (x: number) => String(x).padStart(2, "0")
/** the first note of a series: the id before "~" (the ones made after it are "<root>~<yyyymmdd>") */
export const seriesOf = (id: string): string => id.split("~")[0]
/** the id of the series' note on that day: the same on every device, so two of them make one note */
export function nextId(n: Note, at: number): string {
  const d = new Date(at)
  return `${seriesOf(n.id)}~${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

/** the next one of a repeating note: the same words (tags are in them), time, rule and alert, a to-do on the next date counted
 *  from the day this one was planned for (not from the day it was ticked). null = it does not repeat */
export function spawnNext(n: Note, t: number): Note | null {
  const r = cleanRepeat(n.repeat)
  if (!r) return null
  const at = nextAt(shownAt(n), r, n.timed)
  return { id: nextId(n, at), body: n.body, created: t, updated: t, status: "todo", at, ...(n.timed ? { timed: true as const } : {}), repeat: r, ...(n.star ? { star: true as const } : {}), ...(n.alert ? { alert: n.alert } : {}) }
}

/** is `x` still the next one as it was made for `n`: nothing about it changed since? */
export function isFreshNext(x: Note, n: Note): boolean {
  const want = spawnNext(n, 0)
  if (!want || x.deleted || x.id === n.id || seriesOf(x.id) !== seriesOf(n.id)) return false
  const key = (y: Note) => JSON.stringify([y.body, y.status, y.at, !!y.timed, y.repeat ?? null, !!y.star, y.alert ?? null, y.log?.length || 0])
  return key(x) === key(want)
}

/** the notes to write when a note's status becomes `after` (already on `changed`): the note itself, and
 *  - set to Done, a repeating one: the next one as a new to-do (not when a note of the series stands there already);
 *  - taken back from Done: the next one goes again, if nothing was done with it.
 *  One list = one step of the history, so one Undo takes both back */
export function statusRows(before: Note, changed: Note, all: readonly Note[], t: number): Note[] {
  if (!before.repeat || (before.status === "done") === (changed.status === "done")) return [changed]
  if (changed.status === "done") {
    const next = spawnNext(changed, t)
    if (!next) return [changed]
    const there = all.find((x) => x.id === next.id)
    // the deleted one comes back as the new one; a live one stays as it is
    return there && !there.deleted ? [changed] : [changed, next]
  }
  const fresh = all.filter((x) => isFreshNext(x, before))
  return [changed, ...fresh.map((x) => ({ ...x, deleted: true, updated: t }))]
}

// ---- the repeats to come ----
/** a later repeat of a note, shown on its day: not a note */
export type Ghost = { key: string; note: Note; at: number }
/** so far ahead of today the repeats are worked out */
export const GHOST_YEARS = 2
const GHOST_MAX = 4000

/** the repeats to come between `from` and `to` (to not included), by day: of every repeating note that is not done yet,
 *  the dates after its own, as far as `to`. Only the last open note of a series counts, and a day where a note of the
 *  series stands already has no ghost */
export function ghosts(notes: readonly Note[], from: number, to: number): Map<string, Ghost[]> {
  const out = new Map<string, Ghost[]>()
  const heads = new Map<string, Note>(), taken = new Set<string>()
  for (const n of notes) {
    if (n.deleted || !n.repeat) continue
    const s = seriesOf(n.id)
    taken.add(`${s}|${dayKey(shownAt(n))}`)
    if (n.status === "done") continue
    const h = heads.get(s)
    if (!h || shownAt(n) > shownAt(h)) heads.set(s, n)
  }
  let count = 0
  for (const [s, n] of heads) {
    const r = cleanRepeat(n.repeat)
    if (!r) continue
    for (let at = nextAt(shownAt(n), r, n.timed), i = 0; at < to && i < 1000 && count < GHOST_MAX; at = nextAt(at, r, n.timed), i++) {
      const k = dayKey(at)
      if (at < from || taken.has(`${s}|${k}`)) continue
      const list = out.get(k)
      const g = { key: `${n.id}@${k}`, note: n, at }
      if (list) list.push(g)
      else out.set(k, [g])
      count++
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
  return out
}

/** the days ahead in which repeats are shown: from tomorrow to GHOST_YEARS on */
export function ghostRange(today: number): [number, number] {
  const d = new Date(today)
  return [new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(), new Date(d.getFullYear() + GHOST_YEARS, d.getMonth(), d.getDate() + 1).getTime()]
}

// ---- order inside a day (Month's order is lib/calendar: monthOrder) ----
/** a day's notes as Week shows them: the important ones first, the rest in the order given (time order) */
export function starFirst(notes: readonly Note[]): Note[] {
  return notes.some((n) => n.star) ? [...notes.filter((n) => n.star), ...notes.filter((n) => !n.star)] : (notes as Note[])
}

// ---- the All page ----
const tomorrow = (today: number) => { const d = new Date(today); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() }
const byNewest = (a: Note, b: Note) => shownAt(b) - shownAt(a) || b.id.localeCompare(a.id)

/** Coming up: every note after today that is not done, the nearest first */
export function comingUp(notes: readonly Note[], today: number): Note[] {
  const from = tomorrow(today)
  return notes.filter((n) => !n.deleted && n.status !== "done" && shownAt(n) >= from).sort((a, b) => shownAt(a) - shownAt(b) || a.id.localeCompare(b.id))
}
/** Important: the starred ones, the newest first */
export const important = (notes: readonly Note[]): Note[] => notes.filter((n) => !n.deleted && n.star).sort(byNewest)
/** Open: Doing, then To do, from any day up to and with today (what is past its day stays there and shows here), the
 *  newest first */
export function openNotes(notes: readonly Note[], today: number): Note[] {
  const to = tomorrow(today)
  const of = (s: "doing" | "todo") => notes.filter((n) => !n.deleted && n.status === s && shownAt(n) < to).sort(byNewest)
  return [...of("doing"), ...of("todo")]
}
/** Everything: the months that hold notes (their first day) with how many, the newest first */
export function monthCounts(notes: readonly Note[]): { month: number; count: number }[] {
  const m = new Map<number, number>()
  for (const n of notes) {
    if (n.deleted) continue
    const d = new Date(shownAt(n)), k = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m].map(([month, count]) => ({ month, count })).sort((a, b) => b.month - a.month)
}

/** what has happened: the notes up to the end of today. What looks back (Board, Recap, which tags were used last) leaves
 *  the days to come out */
export function upTo(notes: readonly Note[], today: number): Note[] {
  const to = tomorrow(today)
  return notes.filter((n) => shownAt(n) < to)
}
