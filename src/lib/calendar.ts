/**
 * The Timeline's spans (pure): Day, Week (a calendar week, Monday to Sunday) and Month (a calendar of whole weeks), what a
 * day shows in them and how much of it fits. Unit-tested in calendar.test.ts. All dates are in the device's local time.
 */
import { addDays, dayKey, monthRange, shownAt, startOfDay, type Note } from "./notes"

export type Span = "day" | "week" | "month"
export const SPANS: readonly Span[] = ["day", "week", "month"]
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

/** what is shown: one day, the week or the month `t` is in. The same key = the same page (nothing to draw anew) */
export function spanKey(span: Span, t: number): string {
  return span === "day" ? dayKey(t) : span === "week" ? `w${dayKey(weekStart(t))}` : `m${dayKey(monthRange(t)[0])}`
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
/** a day's notes as Month shows them: what is still open first (Doing, then To do), then the plain thoughts, the finished
 *  ones last. Inside each of these the order given stays (time order) */
export function monthOrder(notes: readonly Note[]): Note[] {
  return notes.map((n, i) => ({ n, i })).sort((a, b) => RANK[a.n.status ?? "none"] - RANK[b.n.status ?? "none"] || a.i - b.i).map((x) => x.n)
}

/** of `count` lines, how many are shown where `room` lines fit: all of them, or one fewer than fit, and "+N more" */
export function shownOf(count: number, room: number): { shown: number; more: number } {
  const shown = Math.min(count, Math.max(0, room))
  return { shown, more: count - shown }
}

// ---- Month on wide screens: a cell = the day's number, up to three notes of one line each, "+N more" ----
export const CELL = { top: 7, number: 24, gap: 3, line: 21.5, more: 17, min: 96, max: 124 } as const
/** how many note lines a cell this high holds beside "+N more" (1 to 3) */
export function cellLines(h: number): number {
  const room = h - CELL.top - CELL.number - CELL.gap - CELL.more
  return Math.max(1, Math.min(3, Math.floor(room / CELL.line)))
}
/** the cells of a month of `rows` weeks in `room` px: as high as fits (within min and max), and their note lines */
export function monthCell(room: number, rows: number): { h: number; lines: number } {
  const h = Math.max(CELL.min, Math.min(CELL.max, Math.floor(room / Math.max(1, rows))))
  return { h, lines: cellLines(h) }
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
