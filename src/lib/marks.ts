/**
 * Day marks (pure): a small icon and a short name on a calendar day ("Christmas", "Blood test"), or on several days in a
 * row ("Xmas break", 24 Dec to 3 Jan: a soft band across them). A mark is not a note: it never shows in the timeline,
 * only on the calendar (Month, Week, Day's header). It ignores the tag filter and saved views: it belongs to the day.
 * Crossing off: a day that has passed gets a thin line through its date number (on by default, a setting), and any day
 * can be crossed off or back by hand (a `day` row). Both sync like notes (kinds "mark" and "day", api/lambda_function.py).
 * Unit-tested in marks.test.ts.
 */
import { addDays, dayKey, parseDayKey, startOfDay } from "./notes"

export type DayMark = {
  id: string
  name: string
  /** a line icon's key (MARK_ICONS), or one emoji */
  icon: string
  /** "#RRGGBB"; absent = the green it has always had (MARK_GREEN) */
  color?: string
  /** its first day, "YYYY-MM-DD" */
  from: string
  /** its last day, when it runs over several */
  to?: string
  /** it comes back every year on the same days */
  yearly?: boolean
  updated: number
  deleted?: boolean
}
/** a day crossed off (or not) by hand: id = its dayKey. `crossed` absent = as the setting says */
export type DayState = { id: string; crossed?: boolean; updated: number; deleted?: boolean }

/** the line icons to pick from (look A), in the picker's order: three rows of seven */
export const MARK_ICONS = [
  "tree", "gift", "cake", "plane", "sun", "heart", "sparkle",
  "medical", "work", "gym", "home", "car", "book", "music",
  "cup", "money", "flag", "moon", "pin", "smile", "sad",
] as const
export type MarkIcon = (typeof MARK_ICONS)[number]
export const isLineIcon = (s: string): s is MarkIcon => (MARK_ICONS as readonly string[]).includes(s)
/** a few emoji to start from (any other can be typed) */
export const MARK_EMOJI = [
  "🎄", "🎁", "🎂", "🎉", "🎆", "✈️", "🏖️", "⛰️",
  "🏠", "💼", "📚", "🎵", "☕", "🍽️", "🏋️", "🏃",
  "🩺", "🦷", "💊", "❤️", "⭐", "🌙", "☀️", "📌",
  "💰", "🚗", "🐶", "👶", "🎓", "✅", "❌", "😊",
] as const
/** the band's and the icon's colour when none was picked: the soft green of the first design (Xmas break) */
export const MARK_GREEN = "#6E9A7E"
export const MAX_MARK_NAME = 60

/** one emoji out of what was typed (the first one; a flag, a family or a skin tone stay whole), or null */
export function oneEmoji(s: string): string | null {
  const text = s.trim()
  if (!text) return null
  let first: string | undefined
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter
  if (Seg) for (const g of new Seg(undefined, { granularity: "grapheme" }).segment(text)) { first = g.segment; break }
  else first = text.match(/^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*)/u)?.[0]
  if (!first || first.length > 16) return null
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first) ? first : null
}

const md = (key: string) => key.slice(5) // "MM-DD"
/** its last day */
export const lastDay = (m: Pick<DayMark, "from" | "to">) => (m.to && m.to > m.from ? m.to : m.from)
/** more than one day: a band */
export const isRange = (m: Pick<DayMark, "from" | "to">) => lastDay(m) !== m.from

/** does the mark stand on this day (a dayKey)? A yearly one: on the same days of every year since its first */
export function covers(m: DayMark, key: string): boolean {
  if (m.deleted || !m.from) return false
  const end = lastDay(m)
  if (key >= m.from && key <= end) return true
  if (!m.yearly || key < m.from) return false
  const a = md(m.from), b = md(end), k = md(key)
  // the year turns inside it (24 Dec to 3 Jan): from its start to the year's end, or from the year's start to its end
  return end.slice(0, 4) === m.from.slice(0, 4) ? k >= a && k <= b : k >= a || k <= b
}

/** the day the mark's run that covers `key` begins on, and ends on (a yearly one: this year's run) */
export function runOf(m: DayMark, key: string): { start: string; end: string } {
  const len = daysBetween(m.from, lastDay(m))
  if (key >= m.from && key <= lastDay(m)) return { start: m.from, end: lastDay(m) }
  const y = Number(key.slice(0, 4))
  for (const yy of [y, y - 1]) {
    const start = `${yy}-${md(m.from)}`, s = parseDayKey(start)
    if (s == null) continue
    const end = dayKey(addDays(s, len))
    if (key >= start && key <= end) return { start, end }
  }
  return { start: key, end: key }
}

/** whole days from a to b (dayKeys) */
export function daysBetween(a: string, b: string): number {
  const x = parseDayKey(a), y = parseDayKey(b)
  return x == null || y == null ? 0 : Math.round((startOfDay(y) - startOfDay(x)) / 86_400_000)
}

/** the marks on a day: one-day marks first (in the order they were made), then the bands (the longest first) */
export function marksOn(marks: readonly DayMark[], key: string): DayMark[] {
  const on = marks.filter((m) => covers(m, key))
  return on.sort((a, b) => Number(isRange(a)) - Number(isRange(b)) || (isRange(a) ? daysBetween(b.from, lastDay(b)) - daysBetween(a.from, lastDay(a)) : 0) || a.from.localeCompare(b.from) || a.id.localeCompare(b.id))
}

export type Band = { mark: DayMark; /** columns, 0 … 6 */ start: number; end: number; /** its first / last day is in this week */ head: boolean; tail: boolean; lane: number }
/** the bands across a week (its seven dayKeys), each on a lane of its own where they meet */
export function weekBands(marks: readonly DayMark[], week: readonly string[]): { bands: Band[]; lanes: number } {
  const out: Band[] = []
  for (const m of marks) {
    if (m.deleted || !isRange(m)) continue
    let i = 0
    while (i < week.length) {
      if (!covers(m, week[i])) { i++; continue }
      const run = runOf(m, week[i])
      let j = i
      while (j + 1 < week.length && covers(m, week[j + 1]) && week[j + 1] <= run.end) j++
      out.push({ mark: m, start: i, end: j, head: week[i] === run.start, tail: week[j] === run.end, lane: 0 })
      i = j + 1
    }
  }
  out.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start) || a.mark.id.localeCompare(b.mark.id))
  const ends: number[] = []
  for (const b of out) {
    let lane = ends.findIndex((e) => e < b.start)
    if (lane < 0) { lane = ends.length; ends.push(b.end) } else ends[lane] = b.end
    b.lane = lane
  }
  return { bands: out, lanes: ends.length }
}

/** is the day crossed off? By hand when it was; otherwise every day before today when the setting is on */
export function crossedOn(key: string, todayKey: string, days: Readonly<Record<string, DayState>>, auto: boolean): boolean {
  const s = days[key]
  if (s && !s.deleted && s.crossed != null) return s.crossed
  return auto && key < todayKey
}
/** the day state a tap on "Cross off" / "Not crossed" writes: the other way round from what is seen now. Where that is
 *  what the setting gives anyway, nothing is kept by hand (crossed undefined) */
export function toggledDay(key: string, todayKey: string, days: Readonly<Record<string, DayState>>, auto: boolean, t: number): DayState {
  const want = !crossedOn(key, todayKey, days, auto)
  const byItself = auto && key < todayKey
  return want === byItself ? { id: key, updated: t } : { id: key, crossed: want, updated: t }
}

/** a mark as it is kept: a name cut short, an icon that is one of ours or one emoji, its last day after its first */
export function cleanMark(m: DayMark): DayMark {
  const out: DayMark = { id: m.id, name: (m.name ?? "").trim().slice(0, MAX_MARK_NAME), icon: isLineIcon(m.icon) ? m.icon : oneEmoji(m.icon ?? "") ?? "flag", from: m.from, updated: m.updated }
  if (m.color && /^#[0-9a-f]{6}$/i.test(m.color)) out.color = m.color
  if (m.to && m.to > m.from) out.to = m.to
  if (m.yearly) out.yearly = true
  if (m.deleted) out.deleted = true
  return out
}

/** a row from the server, as the app keeps it (or null: not a kind of ours, or not a mark at all) */
export function fromServer(kind: string, id: string, data: Record<string, unknown>): DayMark | DayState | null {
  if (kind === "mark") {
    if (typeof data.from !== "string" && !data.deleted) return null
    const m: DayMark = { id, name: String(data.name ?? ""), icon: String(data.icon ?? ""), from: String(data.from ?? ""), updated: Number(data.updated) || 0 }
    if (typeof data.color === "string") m.color = data.color
    if (typeof data.to === "string") m.to = data.to
    if (data.yearly === true) m.yearly = true
    if (data.deleted === true) m.deleted = true
    return m.deleted ? m : cleanMark(m)
  }
  if (kind === "day") {
    const d: DayState = { id, updated: Number(data.updated) || 0 }
    if (typeof data.crossed === "boolean") d.crossed = data.crossed
    if (data.deleted === true) d.deleted = true
    return d
  }
  return null
}
/** last write wins: does what came from the server replace what is here? */
export const takes = (local: { updated: number } | undefined, remote: { updated: number }) => !local || remote.updated > local.updated

/** how far a day is from today, in words' parts: 0 today, 1 tomorrow, -1 yesterday, … */
export const fromToday = (key: string, todayKey: string) => daysBetween(todayKey, key)
