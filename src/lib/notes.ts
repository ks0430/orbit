/**
 * Pure note logic: tags, sessions (notes less than 20 minutes apart), and day / month aggregation.
 * No React, no storage: unit-tested in notes.test.ts. All dates are in the device's local time.
 */

import { inAtom, inFence, isBareMarker, isBlockLine, isNumberTag, parseRich, plain, tagsIn } from "./rich"

export type Note = {
  id: string
  body: string
  /** when it was written (ms) */
  created: number
  /** last change (ms); sync keeps the newest */
  updated: number
  deleted?: boolean
  /** optional task status; none = a plain thought */
  status?: Status
  /** where it stands on the timeline (ms), once it has been moved to another day; absent = `created` */
  at?: number
  /** what happened to it since it was written, oldest first: status changes and moves (at most LOG_MAX) */
  log?: LogEvent[]
  /** files and pictures attached to it (at most FILES_MAX, lib/files.ts); the bytes are kept apart, in the account's file store */
  files?: NoteFile[]
  /** the user set a clock time: `at` is that moment. Without it a note placed on a day by plan stands at that day's
   *  start and is "any time" (lib/plan) */
  timed?: true
  /** it comes again: when it is set to Done, the next one is made (lib/plan) */
  repeat?: Repeat
  /** important */
  star?: true
  /** ring a reminder: on its day, or 1 hour / 1 day / 1 week before (lib/alerts) */
  alert?: Alert
}

/** one attachment: `id` (a uuid) and `name` say where its bytes are kept; `w` / `h` = a picture's size in px;
 *  `thumb` = a small square of it was kept too, for the list */
export type NoteFile = { id: string; name: string; type: string; size: number; w?: number; h?: number; thumb?: boolean }

/** every day / week / month / 3 months / year, or every `n` of them. `d` = the day of the month it is meant for, kept
 *  when that is the 29th, 30th or 31st: a month without it takes its last day, the next one the `d`th again */
export type Repeat = { every: "day" | "week" | "month" | "quarter" | "year"; n?: number; d?: number }

/** when a reminder rings: on the day (at its clock time, or 9:00 for one without), 1 hour, 1 day or 1 week before */
export type Alert = "day" | "1h" | "1d" | "1w"

/** a status change (`s` absent = the status was taken off), or a move (`from` = where it stood before) */
export type LogEvent = { t: number; k: "status"; s?: Status } | { t: number; k: "move"; from: number }
export const LOG_MAX = 40

export type Status = "todo" | "doing" | "done"
export const STATUSES: Status[] = ["todo", "doing", "done"]

/** a tag's settings: review state and (optional) a colour the user picked; synced like notes */
export type TagState = { name: string; state?: "keep" | "archived"; merged_into?: string; color?: string; updated: number; deleted?: boolean }

export const SESSION_GAP = 20 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000

// ---- tags ----
// what counts as a #tag (not numbers like "PR #87", not in code, links or URLs): tagsIn in rich.ts
export function parseTags(body: string): string[] {
  const out: string[] = []
  for (const { tag: t } of tagsIn(body)) if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t)
  return out
}

const lastLine = (t: string) => t.slice(t.lastIndexOf("\n") + 1)

/** the text without its trailing tags (they show as chips); tags inside a sentence stay as written */
export function stripTrailingTags(body: string): string {
  const tags = tagsIn(body)
  let end = body.trimEnd().length
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i]
    if (body.slice(t.rawEnd, end).trim()) break
    const rest = body.slice(0, t.start).trimEnd()
    if (isBareMarker(lastLine(rest)) && rest) break // "- #tag" is a list item, not a trailing tag
    end = rest.length
  }
  return body.slice(0, end)
}

/** the tag goes on the end; after a list, quote, heading or code block on a line of its own, so it doesn't join the last item */
export function addTag(body: string, tag: string): string {
  if (parseTags(body).some((t) => t.toLowerCase() === tag.toLowerCase())) return body
  const b = body.trimEnd()
  const last = lastLine(b)
  const inItem = /^[ \t]{2,}\S/.test(last) && parseRich(b).at(-1)?.k === "li" // an indented second line of a list item
  return `${b}${isBlockLine(last) || inItem ? "\n" : " "}#${tag}`
}

/** takes the tag out, with the space before it; a line left empty goes too. Other lines stay exactly as they are */
export function removeTag(body: string, tag: string): string {
  const k = tag.toLowerCase()
  let out = body
  for (const t of [...tagsIn(body)].reverse()) {
    if (t.tag.toLowerCase() !== k) continue
    const a = out.lastIndexOf("\n", t.start) + 1
    const nl = out.indexOf("\n", t.end)
    const b = nl < 0 ? out.length : nl
    const before = out.slice(a, t.start), after = out.slice(t.end, b)
    const lead = !before.trim() || isBareMarker(before)
    const line = lead ? before + after.trimStart() : before.trimEnd() + after
    if (!line.trim() || (isBareMarker(line) && before.trim())) out = a > 0 ? out.slice(0, a - 1) + out.slice(b) : out.slice(b).replace(/^\n/, "")
    else out = out.slice(0, a) + line + out.slice(b)
  }
  return out === body ? body : out.trimEnd().replace(/^\n+/, "")
}

/** rename #from to #to where it stands (merge); keeps one copy if both were there */
export function renameTag(body: string, from: string, to: string): string {
  const f = from.toLowerCase(), tags = tagsIn(body)
  if (!tags.some((t) => t.tag.toLowerCase() === f)) return body
  if (f !== to.toLowerCase() && tags.some((t) => t.tag.toLowerCase() === to.toLowerCase())) return removeTag(body, from)
  let out = body
  for (const t of [...tags].reverse()) if (t.tag.toLowerCase() === f) out = `${out.slice(0, t.start)}#${to}${out.slice(t.end)}`
  return out
}

/** the #word being typed at the cursor, if any: {query, start}; not for numbers ("#87") or inside code and links */
export function tagAtCursor(text: string, cursor: number): { query: string; start: number } | null {
  const before = text.slice(0, cursor)
  const m = before.match(/(^|[\s(（,，。;；、])#([\p{L}\p{N}_\-.]*)$/u)
  if (!m || isNumberTag(m[2]) || inFence(text, cursor)) return null
  const start = cursor - m[2].length - 1
  return inAtom(text, start) ? null : { query: m[2], start }
}

/** tags by how often they are used (count, then most recent) */
export function tagCounts(notes: Note[]): { tag: string; count: number; last: number; days: number }[] {
  const map = new Map<string, { tag: string; count: number; last: number; dayset: Set<string> }>()
  for (const n of notes) {
    for (const t of parseTags(n.body)) {
      const k = t.toLowerCase()
      const e = map.get(k) ?? { tag: t, count: 0, last: 0, dayset: new Set<string>() }
      e.count++
      e.last = Math.max(e.last, shownAt(n))
      e.dayset.add(dayKey(shownAt(n)))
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

/** the text cut into plain parts and #tag parts (tags anywhere in the text: start, middle, end) */
export function splitTags(text: string): { text: string; tag?: string }[] {
  const out: { text: string; tag?: string }[] = []
  let i = 0
  for (const { tag, start, end } of tagsIn(text)) {
    if (start > i) out.push({ text: text.slice(i, start) })
    out.push({ text: `#${tag}`, tag })
    i = end
  }
  if (i < text.length) out.push({ text: text.slice(i) })
  return out
}

// ---- status ----
/** tapping a status pill: none → to do → doing → done → none */
export function nextStatus(s?: Status): Status | undefined {
  return s === undefined ? "todo" : s === "todo" ? "doing" : s === "doing" ? "done" : undefined
}

/** a copy with the new status (undefined removes it) and a fresh `updated`; a change is written into its log */
export function withStatus(n: Note, status: Status | undefined, t: number): Note {
  const { status: old, ...rest } = n
  const log = old === status ? n.log : logged(n.log, status ? { t, k: "status", s: status } : { t, k: "status" })
  return { ...rest, ...(status ? { status } : {}), ...(log ? { log } : {}), updated: t }
}

export function statusCounts(notes: Note[]): Record<Status, number> {
  const c = { todo: 0, doing: 0, done: 0 }
  for (const n of notes) if (n.status) c[n.status]++
  return c
}

// ---- tag colours ----
/** soft palette the user can pick from (tags are neutral until then): blue, sage, sand, rose, lavender, teal, slate */
export const TAG_COLORS = ["#5B7DB1", "#6E9A7E", "#B8935A", "#B9707A", "#8B7BB8", "#4E9A9C", "#7A8494"]
export const NO_TAG_COLOR = "#A3A9B3"

/** the colour the user picked for the tag (case-insensitive), or undefined = neutral (white chip, ink text, grey dot) */
export function tagColor(tag: string, states?: Record<string, TagState>): string | undefined {
  const picked = states?.[tag.toLowerCase()]?.color
  return picked && /^#[0-9a-f]{6}$/i.test(picked) ? picked : undefined
}

// ---- tag groups (Sessions · Tags) ----
export type TagGroup = { id: string; tag: string | null; start: number; end: number; notes: Note[]; counts: Record<Status, number> }

/** one group per tag (a note with several tags is in each), in order of the tag's first note; untagged notes last */
export function tagGroups(notes: Note[]): TagGroup[] {
  const map = new Map<string, TagGroup>()
  const none: Note[] = []
  for (const n of sortNotes(live(notes))) {
    const tags = parseTags(n.body)
    if (!tags.length) none.push(n)
    for (const t of tags) {
      const k = t.toLowerCase()
      const g = map.get(k) ?? { id: `tag:${k}`, tag: t, start: shownAt(n), end: shownAt(n), notes: [], counts: { todo: 0, doing: 0, done: 0 } }
      g.notes.push(n)
      g.end = shownAt(n)
      map.set(k, g)
    }
  }
  const out = [...map.values()]
  if (none.length) out.push({ id: "tag:", tag: null, start: shownAt(none[0]), end: shownAt(none[none.length - 1]), notes: none, counts: { todo: 0, doing: 0, done: 0 } })
  for (const g of out) g.counts = statusCounts(g.notes)
  return out
}

// ---- tag filter (global, any of the ticked tags) ----
/** does the note have any of the filter's tags (case-insensitive)? an empty filter matches everything */
export function matchesFilter(n: Note, filter: string[]): boolean {
  if (!filter.length) return true
  const want = new Set(filter.map((t) => t.toLowerCase()))
  return parseTags(n.body).some((t) => want.has(t.toLowerCase()))
}

export const filterNotes = (notes: Note[], filter: string[]): Note[] => (filter.length ? notes.filter((n) => matchesFilter(n, filter)) : notes)

/** sessions keep their boundaries from all notes; with a filter each keeps only its matching notes (`total` = all of
 *  them, for "5 of 11 notes") and sessions without a match are dropped */
export function filterSessions(ss: Session[], filter: string[]): (Session & { total?: number })[] {
  if (!filter.length) return ss
  return ss.map((s) => ({ ...s, notes: filterNotes(s.notes, filter), total: s.notes.length })).filter((s) => s.notes.length > 0)
}

/** Tags mode with a filter: only the ticked tags' cards (no "No tag" card) */
export function filterTagGroups(groups: TagGroup[], filter: string[]): TagGroup[] {
  if (!filter.length) return groups
  const want = new Set(filter.map((t) => t.toLowerCase()))
  return groups.filter((g) => g.tag !== null && want.has(g.tag.toLowerCase()))
}

/** add or remove a tag from the filter (case-insensitive) */
export function toggleFilter(filter: string[], tag: string): string[] {
  const k = tag.toLowerCase()
  return filter.some((t) => t.toLowerCase() === k) ? filter.filter((t) => t.toLowerCase() !== k) : [...filter, tag]
}

/** a new note written while filtering: the filter's tags go on the end as trailing tags (ones already written are skipped) */
export const withAutoTags = (body: string, tags: string[]): string => tags.reduce((b, t) => addTag(b, t), body)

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
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/** where a note stands on the timeline: where it was moved to, or when it was written. Everything that places a note in
 *  time (order, days, sessions, counts) goes through here; `created` itself is only "when it was written" */
export const shownAt = (n: Note): number => n.at ?? n.created
/** placed on its day without a clock time: it stands at the day's start, before the day's other notes */
export const anyTime = (n: Note): boolean => n.at != null && !n.timed && n.at === startOfDay(n.at)

export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => shownAt(a) - shownAt(b) || a.id.localeCompare(b.id))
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

// ---- moving a note to another day, and its history ----
/** the log with one more event. Over LOG_MAX the oldest status change goes first: the moves are what the old days' traces are made of */
export function logged(log: LogEvent[] | undefined, e: LogEvent): LogEvent[] {
  const out = [...(log ?? []), e]
  while (out.length > LOG_MAX) {
    const i = out.findIndex((x) => x.k === "status")
    out.splice(i < 0 || i === out.length - 1 ? 0 : i, 1)
  }
  return out
}

/** the note at `now`, on the day of `now`: body, tags and status stay, the move is written into its log.
 *  A note that already stands on that day is returned as it is. One with a clock time keeps it, on the new day */
export function moveToDay(n: Note, now: number): Note {
  const from = shownAt(n)
  if (dayKey(from) === dayKey(now)) return n
  const d = new Date(from), at = n.timed ? new Date(now).setHours(d.getHours(), d.getMinutes(), 0, 0) : now
  return { ...n, at, log: logged(n.log, { t: now, k: "move", from }), updated: now }
}

/** the day it was first moved away from ("from Mon 14 Dec"), if it stands on another day now; null = never moved.
 *  A note written for a day to come, or given a date (lib/plan), was not moved: its log has no move */
export function movedFrom(n: Note): number | null {
  const first = n.at == null ? undefined : n.log?.find((e) => e.k === "move")
  return first && first.k === "move" && dayKey(first.from) !== dayKey(n.at!) ? first.from : null
}
/** has it been moved away from the day it stood on? (then it shows "from Mon 14 Dec") */
export const isMoved = (n: Note): boolean => movedFrom(n) != null

/** one line of a note's history. `day` = the first line of its day (the day is written once per group);
 *  a move: `here` = the latest one ("Moved here"), otherwise "Moved to <the day of t>" */
export type HistoryLine = { t: number; day: boolean } & ({ k: "written" } | { k: "status"; s?: Status } | { k: "move"; here: boolean })

/** the lines to show under a note: written, every status change since, every move. Notes from before the log existed
 *  have only "Written": what happened to them earlier is not known */
export function historyOf(n: Note): HistoryLine[] {
  const log = n.log ?? []
  const lastMove = log.reduce((at, e, i) => (e.k === "move" ? i : at), -1)
  const out: HistoryLine[] = [{ t: n.created, day: true, k: "written" }]
  log.forEach((e, i) => {
    const day = dayKey(e.t) !== dayKey(out[out.length - 1].t)
    out.push(e.k === "move" ? { t: e.t, day, k: "move", here: i === lastMove } : { t: e.t, day, k: "status", ...(e.s ? { s: e.s } : {}) })
  })
  return out
}

/** what a note leaves on a day it was moved away from: `at` = the time it had there, `to` = where it stands now */
export type Trace = { key: string; note: Note; at: number; to: number }

/** the traces to show on `day`: one for every (not deleted) note that once stood on this day and now stands on another */
export function tracesOnDay(notes: Note[], day: number): Trace[] {
  const k = dayKey(day)
  const out: Trace[] = []
  for (const n of live(notes)) {
    if (!n.log || dayKey(shownAt(n)) === k) continue
    const from = n.log.filter((e) => e.k === "move" && dayKey(e.from) === k).map((e) => (e as { from: number }).from).at(-1)
    if (from != null) out.push({ key: `trace:${n.id}`, note: n, at: from, to: shownAt(n) })
  }
  return out.sort((a, b) => a.at - b.at || a.note.id.localeCompare(b.note.id))
}

/** a day's notes and traces in one line of time */
export type DayItem = { key: string; t: number; note?: Note; trace?: Trace }
export function withTraces(notes: Note[], traces: Trace[]): DayItem[] {
  if (!traces.length) return notes.map((n) => ({ key: n.id, t: shownAt(n), note: n }))
  return [...notes.map((n): DayItem => ({ key: n.id, t: shownAt(n), note: n })), ...traces.map((x): DayItem => ({ key: x.key, t: x.at, trace: x }))]
    .sort((a, b) => a.t - b.t || Number(!!a.note) - Number(!!b.note) || a.key.localeCompare(b.key))
}

/** each trace with the session it falls in: the last one that began before it (the first one, when none did) */
export function tracesBySession(ss: Session[], traces: Trace[]): Map<string, Trace[]> {
  const out = new Map<string, Trace[]>()
  if (!ss.length) return out
  for (const x of traces) {
    const s = [...ss].reverse().find((s) => s.start <= x.at) ?? ss[0]
    out.set(s.id, [...(out.get(s.id) ?? []), x])
  }
  return out
}

// ---- sessions ----
export type Session = { id: string; start: number; end: number; notes: Note[]; title: string }

/** a note's first line of plain words, as one line: no Markdown marks, no trailing tags (they are not its words), no
 *  bare addresses. A note that is nothing but tags keeps them; "" = no words at all */
export function firstLine(body: string): string {
  const line = (text: string) => plain(text).split("\n").map((l) => l.replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim()).find(Boolean) ?? ""
  return line(stripTrailingTags(body)) || line(body)
}

/** first words of the first note (its first line with words, no list / heading markers): up to ~12 CJK characters or 4 words */
export function fallbackTitle(notes: Note[]): string {
  const first = notes.find((n) => stripTrailingTags(n.body).trim()) ?? notes[0]
  const text = firstLine(stripTrailingTags(first?.body ?? ""))
  // notes of files only: the first file's name
  if (!text) return notes.find((n) => n.files?.length)?.files![0].name || "Untitled"
  const start = text.split(/[。！？!?]/)[0].trim() || text
  const cjk = /[㐀-鿿]/.test(start)
  if (cjk) return start.length > 12 ? `${start.slice(0, 12)}…` : start
  const words = start.split(" ")
  return words.length > 4 ? `${words.slice(0, 4).join(" ")}…` : start
}

/** group notes (any order) into sessions: a new session starts after a gap of SESSION_GAP or more */
export function sessions(notes: Note[], titles?: Record<string, string | null | undefined>): Session[] {
  const out: Session[] = []
  for (const n of sortNotes(live(notes))) {
    const cur = out[out.length - 1]
    const t = shownAt(n)
    // notes without a clock time (lib/plan) were not written then: they are a group of their own, at the top of their day
    if (cur && t - cur.end < SESSION_GAP && anyTime(n) === anyTime(cur.notes[0])) {
      cur.notes.push(n)
      cur.end = t
    } else out.push({ id: n.id, start: t, end: t, notes: [n], title: "" })
  }
  for (const s of out) s.title = titles?.[s.id] || fallbackTitle(s.notes)
  return out
}

export function notesOnDay(notes: Note[], day: number): Note[] {
  const k = dayKey(day)
  return sortNotes(live(notes).filter((n) => dayKey(shownAt(n)) === k))
}

/** ‹ and ›: a day, a week (the same weekday, so the calendar week before or after: lib/calendar) or a month back or
 *  forward, also ahead of today (days to come hold what is planned). A month is shown by its first day, this month by today */
export function stepDate(scope: "day" | "week" | "month", date: number, n: number, today: number): number {
  if (scope !== "month") return startOfDay(addDays(date, scope === "week" ? n * 7 : n))
  const d = new Date(date), first = new Date(d.getFullYear(), d.getMonth() + n, 1).getTime()
  return first === monthRange(today)[0] ? today : first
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
  for (const n of live(notes)) m.set(dayKey(shownAt(n)), (m.get(dayKey(shownAt(n))) ?? 0) + 1)
  return m
}

export function notesInRange(notes: Note[], from: number, to: number): Note[] {
  return sortNotes(live(notes).filter((n) => shownAt(n) >= from && shownAt(n) < to))
}

export function monthRange(t: number): [number, number] {
  const d = new Date(t)
  return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()]
}

/** Recap's week, the 7 days ending on `end`: [start of the first day, end of the last]. (The Timeline's Week is a
 *  calendar week: lib/calendar) */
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
