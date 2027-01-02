/**
 * The Chats look (EV0-142; pure, unit-tested in chats.test.ts): the notes as chats. A chat is a saved view (lib/views)
 * with a picture and a pin; "Me" is every note, always first. Here: the list's rows (order, last words, time, open
 * to-dos), a chat's messages (the times between them, notes, the reminders that are due), which of them are drawn, what a new
 * note written in a chat is given, and the chats' addresses.
 *
 * Where a note stands in a chat: a chat is read as it was written, so a note stands at the moment it was sent. One
 * planned for a later day stays there too (its bubble says the day), and when its reminder is due the chat says so at
 * that time, as a message of its own: a drawing of the reminder, never a note.
 */
import { alertAt } from "./alerts"
import { dates, type Lang } from "./i18n"
import { addDays, anyTime, dayKey, firstLine, hhmm, parseTags, shownAt, startOfDay, type Note, type Status } from "./notes"
import { isEmpty, MAX_NAME, NO_FILTER, STATUS_PICKS, type Filter, type View, type ViewPicture } from "./views"

/** the chat with every note: not stored, never deleted */
export const ME = "me"

export type Chat = { id: string; name: string; filter: Filter; picture: ViewPicture | null; pinned: boolean; /** in "Tucked away" */ tucked?: boolean; /** "Me" */ me?: boolean }
export const chatOf = (v: View): Chat => ({ id: v.id, name: v.name, filter: v.filter, picture: v.picture ?? null, pinned: !!v.pinned, tucked: !!v.tucked && !v.pinned }) // both: pinned since, by an app that does not know "tucked"
/** `tucked`: kept by lib/chatsPref */
export const meChat = (name: string, tucked = false): Chat => ({ id: ME, name, filter: NO_FILTER, picture: null, pinned: !tucked, tucked, me: true })

// ---- which notes are in a chat ----
const tagCache = new WeakMap<Note, string[]>()
/** a note's tags in lower case, worked out once (a changed note is another object) */
function tagsOf(n: Note): string[] {
  let t = tagCache.get(n)
  if (!t) tagCache.set(n, (t = n.body.includes("#") ? parseTags(n.body).map((x) => x.toLowerCase()) : []))
  return t
}
/** the same answer as lib/views `matches`, quick enough for every note in every chat */
export function inChat(f: Filter): (n: Note) => boolean {
  if (isEmpty(f)) return () => true
  const want = new Set(f.tags.map((t) => t.toLowerCase())), st = new Set<string>(f.statuses)
  return (n) => (!f.star || !!n.star) && (!st.size || st.has(n.status ?? "none")) && (!want.size || tagsOf(n).some((t) => want.has(t)))
}

/** when a note was said: when it was written; moved to today ("Move to today"): then; given an earlier day: that day */
export function saidAt(n: Note): number {
  if (n.at == null) return n.created
  if (n.at < n.created) return n.at
  return n.log?.some((e) => e.k === "move" && e.t === n.at) ? n.at : n.created
}
/** the day a note is for, when its bubble stands on another one */
export const plannedFor = (n: Note): number | null => (n.at != null && dayKey(shownAt(n)) !== dayKey(saidAt(n)) ? shownAt(n) : null)

const bySaid = (a: Note, b: Note) => saidAt(a) - saidAt(b) || a.id.localeCompare(b.id)
/** every note that is there, in the order said: made once for all chats */
export const said = (notes: readonly Note[]): Note[] => notes.filter((n) => !n.deleted).sort(bySaid)

// ---- the list ----
export type ChatRow = { chat: Chat; last: Note | null; /** when that was said */ at: number | null; count: number; /** open to-dos: To do and Doing */ todos: number }

/** one row per chat: Me, then the pinned ones, then the rest; in both the one with the newest note first, and those
 *  without a note last, in the order of the views. `sorted` = said(notes) */
export function chatRows(sorted: readonly Note[], chats: readonly Chat[]): ChatRow[] {
  const rows = chats.map((chat): ChatRow => {
    const ok = inChat(chat.filter)
    let last: Note | null = null, count = 0, todos = 0
    for (const n of sorted) {
      if (!ok(n)) continue
      last = n
      count++
      if (n.status === "todo" || n.status === "doing") todos++
    }
    return { chat, last, at: last && saidAt(last), count, todos }
  })
  const rank = (c: Chat) => (c.me ? 0 : c.pinned ? 1 : 2)
  return rows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r.chat) - rank(b.r.chat) || (b.r.at ?? -Infinity) - (a.r.at ?? -Infinity) || a.i - b.i).map((x) => x.r)
}

// ---- "Tucked away" (EV0-144): the chats put out of the way, in one group that is always the list's last row ----
/** the group's place in the addresses and the lists: never a chat's id (those are uuids) */
export const TUCKED = "tucked"
/** the list itself, and what is in the group, each in the order of `rows` ("Me" first) */
export const mainRows = (rows: readonly ChatRow[]): ChatRow[] => rows.filter((r) => !r.chat.tucked)
export const tuckedRows = (rows: readonly ChatRow[]): ChatRow[] => rows.filter((r) => r.chat.tucked)
/** the open to-dos in the group: a note in several of its chats counts once, and "Me" has no number */
export function tuckedTodos(sorted: readonly Note[], rows: readonly ChatRow[]): number {
  const ins = rows.filter((r) => !r.chat.me && r.todos > 0).map((r) => inChat(r.chat.filter))
  return ins.length ? sorted.filter((n) => (n.status === "todo" || n.status === "doing") && ins.some((ok) => ok(n))).length : 0
}

/** the words for a note that is files only */
export type FileWords = { photo: (n: number) => string; file: (n: number) => string; empty: string }
/** a note as one line of plain text; files only: "Photo", "3 photos", or the file's name */
export function lastLine(n: Note | null, w: FileWords): string {
  if (!n) return w.empty
  const text = firstLine(n.body), files = n.files ?? []
  const wordless = !text || (files.length > 0 && !firstLine(n.body.replace(/(^|\s)#\S+/g, " "))) // tags alone say less than the photo
  if (!wordless || !files.length) return text || w.empty
  const pictures = files.filter((f) => f.type.startsWith("image/")).length
  if (pictures === files.length) return w.photo(pictures)
  return files.length === 1 ? files[0].name : w.file(files.length)
}

/** the time in the list: "11:46" today, "Mon" on a day of this week (from Sunday on), else "12 Dec"; another year: with it */
export function rowTime(at: number | null, now: number, lang: Lang): string {
  if (at == null) return ""
  if (dayKey(at) === dayKey(now)) return hhmm(at)
  const d = new Date(now), sunday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime()
  if (at >= sunday && at < now) return dates.weekdayShort(lang, at)
  const y = new Date(at).getFullYear()
  return y === d.getFullYear() ? dates.dayMonth(lang, at) : lang === "zh" ? `${y}年${dates.dayMonth(lang, at)}` : `${dates.dayMonth(lang, at)} ${y}`
}

// ---- one chat ----
/** the time a group of messages stands under (EV0-145): `first` = the day's first (it says the day too), `clock` = it has a
 *  clock time (not what was given a day by hand: that stands at its start) */
export type TimeLine = { first: boolean; clock: boolean }
/** a time, a note, or a reminder that is due (`note` = the one it is for) */
export type ChatItem = { key: string; t: number } & (({ k: "time" } & TimeLine) | { k: "note"; note: Note } | { k: "due"; note: Note })

/** the notes of a chat and its due reminders in the order of time, without the times between them (`sorted` = said(notes)) */
export function messages(sorted: readonly Note[], f: Filter, now: number): ChatItem[] {
  const ok = inChat(f), out: ChatItem[] = [], due: ChatItem[] = []
  for (const n of sorted) {
    if (!ok(n)) continue
    out.push({ key: n.id, t: saidAt(n), k: "note", note: n })
    const at = alertAt(n) // null once it is done
    if (at != null && at <= now) due.push({ key: `due:${n.id}`, t: Math.max(at, saidAt(n)), k: "due", note: n })
  }
  if (!due.length) return out
  return [...out, ...due].sort((a, b) => a.t - b.t || Number(a.k === "due") - Number(b.k === "due") || a.key.localeCompare(b.key))
}

/** a message more than this after the last time shown gets a time of its own: no bubble is further from the one above it */
export const TIME_GAP = 5 * 60_000
const clocked = (x: ChatItem): boolean => x.k !== "note" || !(anyTime(x.note) && x.note.at === x.t)
/** which messages have a time above them: one for each. Worked out for the whole chat, not for the part that is drawn, so
 *  no time comes, goes or changes when older ones are drawn */
export function timesOf(items: readonly ChatItem[]): (TimeLine | null)[] {
  let day = "", shown = 0, clock = true
  return items.map((x) => {
    const k = dayKey(x.t), first = k !== day, c = clocked(x)
    if (!first && x.t - shown <= TIME_GAP && (clock || !c)) return null
    day = k
    shown = x.t
    clock = c
    return { first, clock: c }
  })
}
/** the message whose time the message `i` stands under */
export function timeOver(times: readonly (TimeLine | null)[], i: number): number {
  while (i > 0 && !times[i]) i--
  return i
}

/** the messages from `from` up to `to` (not included) with the times that stand above them */
export function withTimes(items: readonly ChatItem[], times: readonly (TimeLine | null)[], from = 0, to = items.length): ChatItem[] {
  const out: ChatItem[] = []
  for (let i = Math.max(0, from); i < Math.min(to, items.length); i++) {
    const x = items[i], line = times[i]
    if (line) out.push({ key: `time:${x.key}`, t: x.t, k: "time", ...line })
    out.push(x)
  }
  return out
}

/** how many messages are drawn at first, and how many more when the top (or the end) comes near */
export const PAGE = 40
/** the part of a chat that is drawn: [from, to). `to` null = to the end, whatever comes */
export type Part = { from: number; to: number | null }
export const lastPart = (n: number, page = PAGE): Part => ({ from: Math.max(0, n - page), to: null })
/** the first of the messages that fill `px` above message `end` (not included), when `w` is a bubble's widest line: the
 *  newest screenful is drawn by itself, the rest up to PAGE in such steps after it (EV0-147). Heights are guessed on the
 *  small side, so the place is rather overfilled; always two messages at least, where there are two */
export function fillFrom(items: readonly ChatItem[], times: readonly (TimeLine | null)[], end: number, px: number, w: number): number {
  let i = end
  for (let y = 0; i > 0 && end - i < PAGE && (y < px || end - i < 2); ) { i--; y += leastHeight(items[i], w) + (times[i] ? 42 : 0) }
  return i
}
const WIDE = /[\u2e80-\uffef]/g
/** a bubble is at least this high: its margins and its lines (15.5 px letters, set narrow), a row of pictures or a chip */
function leastHeight(x: ChatItem, w: number): number {
  if (x.k !== "note") return 80
  let lines = 0
  for (const l of x.note.body.replace(/\]\([^)]*\)/g, "]").split("\n")) if (l.trim()) lines += Math.ceil((l.length * 6.5 + (l.match(WIDE)?.length ?? 0) * 9) / Math.max(60, w))
  return 34 + Math.max(1, lines) * 22 + (x.note.files?.length ? 40 : 0)
}
/** the part around message `i` (a day picked, a search hit) */
export const partAt = (i: number, n: number, page = PAGE): Part => {
  const to = i + page
  return { from: Math.max(0, i - Math.round(page / 3)), to: to >= n ? null : to }
}
export const older = (p: Part, page = PAGE): Part => (p.from === 0 ? p : { ...p, from: Math.max(0, p.from - page) })
export const newer = (p: Part, n: number, page = PAGE): Part => (p.to == null ? p : { ...p, to: p.to + page >= n ? null : p.to + page })

/** the message a picked day leads to: its first one, else the next one after it, else the last one; -1 = none at all */
export function dayIndex(items: readonly ChatItem[], day: number): number {
  const i = items.findIndex((x) => x.t >= startOfDay(day))
  return i < 0 ? items.length - 1 : i
}

/** the next moment the chats look different by themselves: a reminder falls due, or midnight */
export function nextTurn(notes: readonly Note[], now: number): number {
  const d = new Date(now)
  let t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
  for (const n of notes) { const at = alertAt(n); if (at != null && at > now && at < t) t = at }
  return t
}

/** "Today 09:00", "Yesterday 22:55", "Sun 13 Dec 18:20": a moment with its day; `clock` false = the day alone */
export function dayTime(t: number, now: number, lang: Lang, clock = true): string {
  const k = dayKey(t)
  const day = k === dayKey(addDays(now, -1)) ? dates.yesterday(lang) : dates.dayBar(lang, t, k === dayKey(now))
  return clock ? `${day} ${hhmm(t)}` : day
}

// ---- writing in a chat ----
/** what a note written in a chat is given: the first of its tags (any one of them puts it there: as with a saved view on
 *  the calendar), its status when it shows exactly one, the star */
export function chatGives(f: Filter): { tags: string[]; status?: Status; star: boolean } {
  const only = f.statuses.length === 1 ? f.statuses[0] : null
  return { tags: f.tags.slice(0, 1), ...(only && only !== "none" ? { status: only } : {}), star: f.star }
}
/** does a plain note written there stay in the chat? (not when it shows, say, To do and Doing: neither is given) */
export const keepsNew = (f: Filter): boolean => f.statuses.length < 2 || f.statuses.includes("none")

/** the tag a chat's bubbles need not repeat: its only one */
export const ownTag = (f: Filter): string | null => (f.tags.length === 1 ? f.tags[0] : null)

// ---- a picture without any work ----
/** soft grounds for an emoji or a letter; the last three are deep ones */
export const PICTURE_COLORS = ["#DCE7DC", "#E3E3F4", "#F3E3D3", "#F5EDC9", "#F3DCDD", "#D9E6EE", "#E6E4DF", "#3F4A5E", "#4F5D50", "#6B4F57"]
const SOFT = 7
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)!) >>> 0; return h }
const EMOJI_FIRST = /^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*)/u

export type Face = { file?: NonNullable<ViewPicture["file"]>; emoji?: string; letter: string; color: string }
/** what is drawn for a chat: the picture chosen; else an emoji the name begins with, ✅ for a chat of to-dos, ⭐ for one of
 *  important notes, or the name's first letter, on a soft colour that is always the same for that chat */
export function faceOf(c: Pick<Chat, "id" | "name" | "filter" | "picture">): Face {
  const name = c.name.trim(), p = c.picture
  const begins = name.match(EMOJI_FIRST)?.[0]
  const kind = c.filter.tags.length ? undefined : c.filter.statuses.length && !c.filter.statuses.includes("none") ? "✅" : c.filter.star ? "⭐" : undefined
  const emoji = p ? p.emoji : begins ?? kind
  return {
    ...(p?.file ? { file: p.file } : {}), ...(emoji ? { emoji } : {}),
    letter: ([...name.replace(EMOJI_FIRST, "").trim()][0] ?? "#").toUpperCase(),
    color: p?.color ?? PICTURE_COLORS[hash(c.id) % SOFT],
  }
}

/** a tag to offer for a new chat by its name: "Home & bills" → "home-bills"; null = nothing to make one of */
export function tagFor(name: string): string | null {
  const t = name.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, MAX_NAME)
  return t && /\p{L}/u.test(t) ? t : null
}

/** "#travel · To do · ★ Important": what a chat shows, in a line */
export function showsLine(f: Filter, w: { status: Record<Status, string>; none: string; important: string }): string {
  return [f.tags.map((t) => `#${t}`).join(" "), ...STATUS_PICKS.filter((s) => f.statuses.includes(s)).map((s) => (s === "none" ? w.none : w.status[s])), f.star ? `★ ${w.important}` : ""].filter(Boolean).join(" · ")
}

// ---- addresses ----
export const CHATS = "/chats"
/** only the chat's id: never a name or a word (its files' filter is a query after it: lib/pageUrl) */
export const chatPath = (id: string) => `${CHATS}/${encodeURIComponent(id)}`
/** phones: the group is a page */
export const TUCKED_PATH = `${CHATS}/${TUCKED}`
/** beside a chat the list shows either the chats or the group, and `?list=` says which when it is not the one that goes
 *  with the chat (a tucked chat: the group; any other, and the bare /chats: the chats) */
export const LISTS = { main: "main", tucked: TUCKED } as const
export const asList = (v: unknown): keyof typeof LISTS | undefined => (v === LISTS.main || v === LISTS.tucked ? v : undefined)
/** does the list beside the chat show the group? `chatTucked` = the chat that is open is in it, `any` = something is */
export const showsGroup = (list: unknown, chatTucked: boolean, any: boolean): boolean => any && (asList(list) ? list === LISTS.tucked : chatTucked)
/** what `?list=` has to be for that (undefined = nothing to say) */
export const listFor = (group: boolean, chatTucked: boolean): keyof typeof LISTS | undefined => (group === chatTucked ? undefined : group ? "tucked" : "main")
