/** What the notes page shows, as the query of its web address (EV0-141; pure, the browser's side is lib/webHistory and
 *  lib/usePageUrl). Short, and a default is left out: "/" is Day, today, List, no filter.
 *    /?scope=week&date=2026-12-09&tag=travel&status=todo
 *    /?date=2026-12-10&view=chat · /?scope=month&date=2027-01 · /?scope=all&view=list&star=1 · /?saved=<id>
 *  scope = the span, date = the day (Week: any day of it; Month: the month; All and Files have none), view = Day's or
 *  All's layout, saved = the saved view in use (with tag / status / star only when its filter was changed), tag and
 *  status once for each. Nobody's words go in it: no search, no note text. Everything read is checked; what is not
 *  known is dropped. */
import { dateless, isSpan, monthStart, sameSpan, type Span } from "./calendar"
import { isDayView, type AllLayout, type DayView } from "./dayView"
import { dayKey, startOfDay } from "./notes"
import { ALL_FILES, isChatKind, type ChatFilter } from "./gallery"
import { cleanFilter, isEmpty, type Filter } from "./views"

/** a page's parameters: what the router holds (one value, several, or none) */
export type Params = Record<string, string | string[] | undefined>
export const PAGE_KEYS = ["scope", "date", "view", "saved", "tag", "status", "star"] as const

export type PageNow = {
  scope: Span
  date: number
  /** Month: the month in sight (its first day) */
  month: number
  view: DayView
  allView: AllLayout
  /** the saved view in use, and whether its filter was changed */
  saved: string | null
  edited: boolean
  filter: Filter
}

/** a page read from an address. Absent = the address does not say (All has no date, Week no layout) */
export type UrlPage = { scope: Span; date?: number; view?: DayView; allView?: AllLayout; saved: string | null; /** null = none in the address */ filter: Filter | null }

const two = (n: number) => String(n).padStart(2, "0")
const monthKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}` }

/** every key of PAGE_KEYS, `undefined` where the default stands (so it also clears what was there) */
/** `sayDay`: Day is named too (the Chats look: a bare "/" opens the chats there, EV0-142) */
export function encodePage(p: PageNow, today: number, sayDay = false): Params {
  const out: Params = Object.fromEntries(PAGE_KEYS.map((k) => [k, undefined]))
  if (p.scope !== "day" || sayDay) out.scope = p.scope
  if (p.scope === "month") { if (p.month !== monthStart(today)) out.date = monthKey(p.month) }
  else if (!dateless(p.scope) && !sameSpan(p.scope, p.date, today)) out.date = dayKey(p.date)
  if (p.scope === "day" && p.view !== "list") out.view = p.view
  if (p.scope === "all" && p.allView !== "coming") out.view = p.allView
  if (p.saved) out.saved = p.saved
  if (!p.saved || p.edited) {
    if (p.filter.tags.length) out.tag = [...p.filter.tags]
    if (p.filter.statuses.length) out.status = [...p.filter.statuses]
    if (p.filter.star) out.star = "1"
  }
  return out
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string")
const one = (v: unknown): string | undefined => list(v)[0]

/** "2026-12-15" or "2026-12" (its first day; this month: today), a real date of a sensible year, or null */
export function readDate(v: string | undefined, today: number): number | null {
  const m = v?.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/)
  if (!m) return null
  const y = +m[1], mo = +m[2], d = m[3] ? +m[3] : 1
  if (y < 1970 || y > 2200) return null
  const t = new Date(y, mo - 1, d)
  if (t.getFullYear() !== y || t.getMonth() !== mo - 1 || t.getDate() !== d) return null
  return !m[3] && t.getTime() === monthStart(today) ? startOfDay(today) : t.getTime()
}

/** does the address say anything about the page? */
export const saysPage = (q: Params): boolean => PAGE_KEYS.some((k) => list(q[k]).some(Boolean))

export function decodePage(q: Params, today: number): UrlPage {
  const s = one(q.scope), scope: Span = isSpan(s) ? s : "day"
  const view = one(q.view)
  const f = cleanFilter({ tags: list(q.tag), statuses: list(q.status), star: one(q.star) === "1" })
  const saved = one(q.saved)
  const out: UrlPage = { scope, saved: saved && saved.length <= 80 ? saved : null, filter: isEmpty(f) ? null : f }
  if (!dateless(scope)) out.date = readDate(one(q.date), today) ?? startOfDay(today)
  if (scope === "day") out.view = isDayView(view) ? view : "list"
  if (scope === "all") out.allView = view === "list" ? "list" : "coming"
  return out
}

/** the page's own keys as a query, always in the same order: two addresses are the same page when this is the same */
export function pageQuery(q: Params, keys: readonly string[] = PAGE_KEYS): string {
  const u = new URLSearchParams()
  for (const k of keys) for (const v of list(q[k])) u.append(k, v)
  return u.toString()
}

/** a query string as parameters */
export function readQuery(search: string): Params {
  const out: Params = {}
  const u = new URLSearchParams(search)
  for (const k of new Set(u.keys())) { const all = u.getAll(k); out[k] = all.length > 1 ? all : all[0] }
  return out
}

// ---- a chat's files (EV0-155): /chats/<id>?files=pdf&tags=Luk&tags=VWAP&notag=1 ----
/** files = the type ("all" = every one; absent = the chat shows its messages), tags once for each, notag = those without */
export const CHAT_FILES_KEYS = ["files", "tags", "notag"] as const
/** every key of CHAT_FILES_KEYS, `undefined` where there is nothing to say; null = the messages */
export const encodeChatFiles = (f: ChatFilter | null): Params => ({
  files: f?.kind,
  tags: f?.tags.length ? [...f.tags] : undefined,
  notag: f?.untagged ? "1" : undefined,
})
export function decodeChatFiles(q: Params): ChatFilter | null {
  const kind = one(q.files)
  if (!kind) return null
  return { kind: isChatKind(kind) ? kind : ALL_FILES.kind, tags: cleanFilter({ tags: list(q.tags) }).tags, untagged: one(q.notag) === "1" }
}
