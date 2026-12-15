/**
 * Pure note logic: tags, sessions (notes less than 20 minutes apart), and day / week / month aggregation.
 * No React, no storage: unit-tested in notes.test.ts. All dates are in the device's local time.
 */

export type Note = {
  id: string
  body: string
  /** when it was written (ms) */
  created: number
  /** last change (ms); sync keeps the newest */
  updated: number
  deleted?: boolean
}

export type TagState = { name: string; state?: "keep" | "archived"; merged_into?: string; updated: number; deleted?: boolean }

export const SESSION_GAP = 20 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000

// ---- tags ----
/** #tag: letters (any script), digits, _ - and . inside; ends at space or punctuation */
const TAG_RE = /(^|[\s(（,，。;；、])#([\p{L}\p{N}_][\p{L}\p{N}_\-.]*)/gu

export function parseTags(body: string): string[] {
  const out: string[] = []
  for (const m of body.matchAll(TAG_RE)) {
    const t = m[2].replace(/[.\-]+$/, "")
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t)
  }
  return out
}

/** the text without its trailing tags (they show as chips); tags inside a sentence stay as written */
export function stripTrailingTags(body: string): string {
  return body.replace(/(\s*#[\p{L}\p{N}_][\p{L}\p{N}_\-.]*)+\s*$/u, "").trimEnd()
}

export function addTag(body: string, tag: string): string {
  if (parseTags(body).some((t) => t.toLowerCase() === tag.toLowerCase())) return body
  return `${body.trimEnd()} #${tag}`
}

export function removeTag(body: string, tag: string): string {
  const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return body.replace(new RegExp(`(^|\\s)#${esc}(?![\\p{L}\\p{N}_\\-])`, "giu"), "$1").replace(/[ \t]{2,}/g, " ").trim()
}

/** rename #from to #to in a note (merge); keeps one copy if both were there */
export function renameTag(body: string, from: string, to: string): string {
  if (!parseTags(body).some((t) => t.toLowerCase() === from.toLowerCase())) return body
  return addTag(removeTag(body, from), to)
}

/** the #word being typed at the cursor, if any: {query, start} */
export function tagAtCursor(text: string, cursor: number): { query: string; start: number } | null {
  const before = text.slice(0, cursor)
  const m = before.match(/(^|[\s(（,，。;；、])#([\p{L}\p{N}_\-.]*)$/u)
  if (!m) return null
  return { query: m[2], start: cursor - m[2].length - 1 }
}

/** tags by how often they are used (count, then most recent) */
export function tagCounts(notes: Note[]): { tag: string; count: number; last: number; days: number }[] {
  const map = new Map<string, { tag: string; count: number; last: number; dayset: Set<string> }>()
  for (const n of notes) {
    for (const t of parseTags(n.body)) {
      const k = t.toLowerCase()
      const e = map.get(k) ?? { tag: t, count: 0, last: 0, dayset: new Set<string>() }
      e.count++
      e.last = Math.max(e.last, n.created)
      e.dayset.add(dayKey(n.created))
      map.set(k, e)
    }
  }
  return [...map.values()]
    .map(({ dayset, ...e }) => ({ ...e, days: dayset.size }))
    .sort((a, b) => b.count - a.count || b.last - a.last)
}

export function notesWithTag(notes: Note[], tag: string): Note[] {
  const k = tag.toLowerCase()
  return sortNotes(notes.filter((n) => parseTags(n.body).some((t) => t.toLowerCase() === k)))
}

// ---- time ----
export function dayKey(t: number | Date): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
export function startOfDay(t: number | Date): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
/** the same time n days later, across daylight-saving changes */
export function addDays(t: number, n: number): number {
  const d = new Date(t)
  d.setDate(d.getDate() + n)
  return d.getTime()
}
export function parseDayKey(k: string): number | null {
  const m = k.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (!m) return null
  return new Date(+m[1], +m[2] - 1, +m[3]).getTime()
}
export const hhmm = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
/** hours since midnight, e.g. 22.5 for 22:30 */
export const hourOf = (t: number) => {
  const d = new Date(t)
  return d.getHours() + d.getMinutes() / 60
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))
}
export const live = (notes: Note[]) => notes.filter((n) => !n.deleted)

/** soft delete (or restore) a batch in one go: the same `updated` stamp for all; already-deleted notes are skipped when deleting */
export const markDeleted = (notes: Note[], deleted: boolean, t: number): Note[] =>
  notes.filter((n) => !deleted || !n.deleted).map((n) => ({ ...n, deleted, updated: t }))

/** select mode: toggle a group (a session) — all selected → unselect them, otherwise select all of them */
export function toggleGroup(selected: string[], ids: string[]): string[] {
  const has = new Set(selected)
  if (ids.length && ids.every((id) => has.has(id))) return selected.filter((id) => !ids.includes(id))
  return [...selected, ...ids.filter((id) => !has.has(id))]
}

// ---- sessions ----
export type Session = { id: string; start: number; end: number; notes: Note[]; title: string }

/** first words of the first note: up to ~12 CJK characters or 4 words */
export function fallbackTitle(notes: Note[]): string {
  const first = notes.find((n) => stripTrailingTags(n.body).trim()) ?? notes[0]
  const text = stripTrailingTags(first?.body ?? "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim()
  if (!text) return "Untitled"
  const firstLine = text.split(/[\n。！？!?]/)[0].trim() || text
  const cjk = /[㐀-鿿]/.test(firstLine)
  if (cjk) return firstLine.length > 12 ? `${firstLine.slice(0, 12)}…` : firstLine
  const words = firstLine.split(" ")
  return words.length > 4 ? `${words.slice(0, 4).join(" ")}…` : firstLine
}

/** group notes (any order) into sessions: a new session starts after a gap of SESSION_GAP or more */
export function sessions(notes: Note[], titles?: Record<string, string | null | undefined>): Session[] {
  const out: Session[] = []
  for (const n of sortNotes(live(notes))) {
    const cur = out[out.length - 1]
    if (cur && n.created - cur.end < SESSION_GAP) {
      cur.notes.push(n)
      cur.end = n.created
    } else out.push({ id: n.id, start: n.created, end: n.created, notes: [n], title: "" })
  }
  for (const s of out) s.title = titles?.[s.id] || fallbackTitle(s.notes)
  return out
}

export function notesOnDay(notes: Note[], day: number): Note[] {
  const k = dayKey(day)
  return sortNotes(live(notes).filter((n) => dayKey(n.created) === k))
}

/** the 7 days ending on `end` (newest first), each with its sessions, as in the Week view */
export function week(notes: Note[], end: number): { day: number; sessions: Session[]; count: number }[] {
  const out = []
  for (let i = 0; i < 7; i++) {
    const day = startOfDay(addDays(end, -i))
    const ss = sessions(notesOnDay(notes, day))
    out.push({ day, sessions: ss, count: ss.reduce((a, s) => a + s.notes.length, 0) })
  }
  return out
}

/** the month of `t` as calendar weeks (Monday first); null cells pad the first and last week */
export function monthGrid(t: number): (number | null)[][] {
  const d = new Date(t)
  const first = new Date(d.getFullYear(), d.getMonth(), 1)
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  const lead = (first.getDay() + 6) % 7
  const cells: (number | null)[] = Array(lead).fill(null)
  for (let i = 1; i <= days; i++) cells.push(new Date(d.getFullYear(), d.getMonth(), i).getTime())
  while (cells.length % 7) cells.push(null)
  const rows = []
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7))
  return rows
}

/** notes per day (dayKey -> count) */
export function countsByDay(notes: Note[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const n of live(notes)) m.set(dayKey(n.created), (m.get(dayKey(n.created)) ?? 0) + 1)
  return m
}

export function notesInRange(notes: Note[], from: number, to: number): Note[] {
  return sortNotes(live(notes).filter((n) => n.created >= from && n.created < to))
}

export function monthRange(t: number): [number, number] {
  const d = new Date(t)
  return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()]
}

/** the 7 days ending on `end`: [start of the first day, end of the last] */
export function weekRange(end: number): [number, number] {
  return [startOfDay(addDays(end, -6)), startOfDay(addDays(end, 1))]
}

/** one point per day between from and to */
export function dailySeries(notes: Note[], from: number, to: number): { day: number; count: number }[] {
  const c = countsByDay(notes)
  const out = []
  for (let d = startOfDay(from); d < to; d = startOfDay(addDays(d, 1))) out.push({ day: d, count: c.get(dayKey(d)) ?? 0 })
  return out
}

/** "9 – 15 Dec" or "28 Nov – 4 Dec" */
export function rangeLabel(from: number, toInclusive: number): string {
  const a = new Date(from), b = new Date(toInclusive)
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}`
  return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`
}

/** a one-line local summary: from the first session's title to the last one's */
export function arcLine(notes: Note[], lang?: "en" | "zh"): string {
  const ss = sessions(notes)
  if (!ss.length) return ""
  // the UI language when given; otherwise guessed from the notes
  const cjk = lang ? lang === "zh" : notes.some((n) => /[㐀-鿿]/.test(n.body))
  const a = ss[0].title, b = ss[ss.length - 1].title
  if (ss.length === 1 || a === b) return cjk ? `关于 “${a}”` : `About “${a}”`
  return cjk ? `从 “${a}” 到 “${b}”` : `From “${a}” to “${b}”`
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
export { DAY }
