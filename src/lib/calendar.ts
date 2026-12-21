/**
 * The Timeline's spans (pure): Day, Week (a calendar week, Monday to Sunday) and Month (a calendar that runs on from month
 * to month: one long list of weeks on wide screens, the months one under the other on phones), what a day shows in them,
 * how much of it fits and what is in sight. Unit-tested in calendar.test.ts. All dates are in the device's local time.
 */
import { addDays, dayKey, monthRange, shownAt, startOfDay, type Note } from "./notes"

export type Span = "day" | "week" | "month" | "all" | "files"
export const SPANS: readonly Span[] = ["day", "week", "month", "all", "files"]
/** Files is a tab of the span switch, kept on this device only: a saved view's row (synced, checked by the API) keeps
 *  the date spans alone */
export const DATE_SPANS: readonly Span[] = ["day", "week", "month", "all"]
/** All and Files have no date: no ‹ date › in the bar */
export const dateless = (s: Span) => s === "all" || s === "files"
export const isSpan = (v: unknown): v is Span => typeof v === "string" && (SPANS as readonly string[]).includes(v)

/** Monday 00:00 of the week `t` is in */
export function weekStart(t: number): number {
  const d = new Date(startOfDay(t))
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** the seven days of that week, Monday first (each at 00:00) */
export const weekDays = (t: number): number[] => Array.from({ length: 7 }, (_, i) => startOfDay(addDays(weekStart(t), i)))

/** the month of `t` as whole weeks, Monday first. Every cell is a day: the first and last week reach into the months beside it */
export function monthWeeks(t: number): number[][] {
  const [first, next] = monthRange(t)
  const rows: number[][] = []
  for (let d = weekStart(first); d < next; d = startOfDay(addDays(d, 7))) rows.push(weekDays(d))
  return rows
}

/** what is shown: one day, or the week `t` is in. The same key = the same page (nothing to draw anew). Month is one page
 *  for all its months: it scrolls from one to the next */
export function spanKey(span: Span, t: number): string {
  return span === "day" ? dayKey(t) : span === "week" ? `w${dayKey(weekStart(t))}` : span // Month, All and Files: one page each
}
export const sameSpan = (span: Span, a: number, b: number) => spanKey(span, a) === spanKey(span, b)

/** the notes of each day they stand on (dayKey → notes, in the order given) */
export function notesByDay(notes: readonly Note[]): Map<string, Note[]> {
  const m = new Map<string, Note[]>()
  for (const n of notes) {
    if (n.deleted) continue
    const k = dayKey(shownAt(n)), list = m.get(k)
    if (list) list.push(n)
    else m.set(k, [n])
  }
  return m
}

const RANK = { doing: 0, todo: 1, none: 2, done: 3 } as const
/** the important ones lead, whatever their status, unless they are finished: those lead the finished ones */
const rank = (n: Note) => (n.status === "done" ? (n.star ? 3 : 4) : n.star ? -1 : RANK[n.status ?? "none"])
/** a day's notes as Month shows them: the important ones first, then what is still open (Doing, then To do), then the
 *  plain thoughts, the finished ones last. Inside each of these the order given stays: time order, so the ones without a
 *  clock time (they stand at the day's start) come before the timed ones */
export function monthOrder(notes: readonly Note[]): Note[] {
  return notes.map((n, i) => ({ n, i })).sort((a, b) => rank(a.n) - rank(b.n) || a.i - b.i).map((x) => x.n)
}

/** of `count` lines, how many are shown where `room` lines fit: all of them, or one fewer than fit, and "+N more" */
export function shownOf(count: number, room: number): { shown: number; more: number } {
  const shown = Math.min(count, Math.max(0, room))
  return { shown, more: count - shown }
}

// ---- Month runs on from month to month ----
/** the first day of the month of `t`, or of the month `n` months after it (before it: negative) */
export function monthStart(t: number, n = 0): number {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime()
}
/** how many months the month of `b` is after the month of `a` */
export function monthsApart(a: number, b: number): number {
  const x = new Date(a), y = new Date(b)
  return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth()
}

const WEEK = 7 * 24 * 60 * 60 * 1000
/** wide: the weeks are rows of one list. The row of the week `day` is in, counted from the week of `first` (row 0) */
export const weekRow = (first: number, day: number): number => Math.round((weekStart(day) - weekStart(first)) / WEEK)
/** the Monday of row `i` */
export function rowWeek(first: number, i: number): number {
  const d = new Date(weekStart(first))
  d.setDate(d.getDate() + 7 * i)
  return d.getTime()
}
/** the rows to draw: those in sight (the list is scrolled to `y`, `view` px are seen, a row is `h` high) and `spare`
 *  more above and below, inside 0 … count - 1. [first, last]; nothing to draw = [0, -1] */
export function rowsInSight(y: number, h: number, view: number, count: number, spare: number): [number, number] {
  if (count <= 0 || h <= 0) return [0, -1]
  const from = Math.max(0, Math.floor(y / h) - spare), to = Math.min(count - 1, Math.ceil((y + view) / h) - 1 + spare)
  return [Math.min(from, count - 1), Math.max(to, Math.min(from, count - 1))]
}
/** the month that fills most of what is in sight (its first day): every day counts by how much of its row is seen.
 *  Two months seen alike: the earlier one */
export function monthInSight(first: number, h: number, y: number, view: number): number {
  const seen = new Map<number, number>()
  for (let i = Math.max(0, Math.floor(y / h)); i * h < y + Math.max(view, 1); i++) {
    const part = Math.min((i + 1) * h, y + Math.max(view, 1)) - Math.max(i * h, y)
    for (const d of weekDays(rowWeek(first, i))) seen.set(monthStart(d), (seen.get(monthStart(d)) ?? 0) + part)
  }
  let best = monthStart(rowWeek(first, Math.max(0, Math.floor(y / h)))), most = 0
  for (const [m, v] of [...seen].sort((a, b) => a[0] - b[0])) if (v > most + 1e-6) { best = m; most = v }
  return best
}

/** phones: the months stand one under the other, each a title and its weeks (and a gap). Where each of `count` months
 *  from the month of `first` begins; one more at the end = where the run ends */
export function monthTops(first: number, count: number, size: { title: number; row: number; gap: number }): number[] {
  const tops = [0]
  for (let k = 0; k < count; k++) tops.push(tops[k] + size.title + monthWeeks(monthStart(first, k)).length * size.row + size.gap)
  return tops
}
/** the block the line at `y` runs through (before the first: the first; past the last: the last) */
export function blockAt(tops: readonly number[], y: number): number {
  let k = 0
  while (k + 2 < tops.length && tops[k + 1] <= y) k++
  return k
}
/** the block that fills most of what is in sight (`view` px from `y`); two alike: the earlier one */
export function blockInSight(tops: readonly number[], y: number, view: number): number {
  let best = blockAt(tops, y), most = 0
  for (let k = 0; k + 1 < tops.length; k++) {
    const part = Math.min(tops[k + 1], y + Math.max(view, 1)) - Math.max(tops[k], y)
    if (part > most + 1e-6) { best = k; most = part }
  }
  return best
}
/** the blocks to draw: those within `spare` px of what is in sight. [first, last]; nothing = [0, -1] */
export function blocksInSight(tops: readonly number[], y: number, view: number, spare: number): [number, number] {
  let from = -1, to = -1
  for (let k = 0; k + 1 < tops.length; k++) {
    if (tops[k + 1] <= y - spare || tops[k] >= y + view + spare) continue
    if (from < 0) from = k
    to = k
  }
  return from < 0 ? [0, -1] : [from, to]
}

// ---- Month on wide screens: a cell = the day's number, up to three notes of one line each, "+N more" ----
export const CELL = { top: 7, number: 24, gap: 3, line: 21.5, more: 17, min: 96, max: 124 } as const
/** how many note lines a cell this high holds beside "+N more" (1 to 3) */
export function cellLines(h: number): number {
  const room = h - CELL.top - CELL.number - CELL.gap - CELL.more
  return Math.max(1, Math.min(3, Math.floor(room / CELL.line)))
}
/** the weeks scroll by in `room` px: so many whole weeks are in sight at once, each this high (about the roomy cell,
 *  never lower than the least), with their note lines */
export function monthRows(room: number): { rows: number; h: number; lines: number } {
  let rows = Math.max(1, Math.round(room / CELL.max))
  if (rows > 1 && room / rows < CELL.min) rows--
  const h = Math.max(CELL.min, Math.floor(room / rows))
  return { rows, h, lines: cellLines(h) }
}

// ---- Week on wide screens: a column of notes, each its time and up to two lines of words ----
/** about how wide the words are, in ems: Chinese and other full-width characters 1, the rest about half */
export function textEms(s: string): number {
  let w = 0
  for (const c of s) w += c > "⺀" ? 1 : c === " " ? 0.3 : /[A-Z0-9mwMW@#%&]/.test(c) ? 0.68 : 0.54
  return w
}
/** the lines (1 or 2) the words take in a column `width` px wide at `size` px. In doubt 2: a note must not be cut short */
export const linesIn = (s: string, width: number, size: number): 1 | 2 => (textEms(s) * size > width * 0.88 ? 2 : 1)

/** how many of the rows (their heights, in order) fit in `room` px. Unless all fit, room is kept for the "+N more" line */
export function fitCount(heights: readonly number[], room: number, more: number): number {
  let used = 0, n = 0
  for (const h of heights) {
    if (used + h > room) break
    used += h
    n++
  }
  if (n === heights.length) return n
  while (n > 0 && used + more > room) used -= heights[--n]
  return n
}
