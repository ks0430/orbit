/** Saved views and the filter (pure; the state is lib/viewState, the sheets ui/ViewSheets). The filter narrows every span
 *  (Day, Week, Month, All) and search: notes with ANY of its tags, in ANY of its statuses, and (`star`) only the
 *  important ones; a part left empty lets everything through. A saved view = a name + a filter + the span last used
 *  with it; views sync with the account like notes (kind "view", last write wins on `updated`, deletes are soft). */
import { DATE_SPANS, type Span } from "./calendar"
import { cleanFiles } from "./files"
import { oneEmoji } from "./marks"
import { filterTagGroups, parseTags, statusCounts, type Note, type NoteFile, type Session, type Status, type TagGroup } from "./notes"

/** a status to filter by; "none" = a plain thought (no status) */
export type StatusPick = Status | "none"
export const STATUS_PICKS: StatusPick[] = ["todo", "doing", "done", "none"]

export type Filter = { tags: string[]; statuses: StatusPick[]; star: boolean }
export const NO_FILTER: Filter = { tags: [], statuses: [], star: false }

/** a chat's picture (EV0-142): a photo, else an emoji (or the name's first letter) on a colour */
export type ViewPicture = { file?: NoteFile; emoji?: string; color?: string }

export type View = {
  id: string
  name: string
  filter: Filter
  /** the span last used with it (Day · Week · Month · All); absent = the one in use when it is opened */
  span?: Span
  /** its place in the list, low first */
  order: number
  /** the Chats look (EV0-142): its picture (null = the one it gets by itself again), whether it is kept at the top, and
   *  whether it is tucked away (EV0-144). All optional; absent = never set here, so a row that does not mention them says
   *  nothing about them (mergeView) */
  picture?: ViewPicture | null
  pinned?: boolean
  tucked?: boolean
  updated: number
  deleted?: boolean
}

/** the built-in view "Important" (only the starred notes): not stored, not editable */
export const IMPORTANT = "important"
export const MAX_NAME = 60
export const MAX_TAGS = 40

const low = (s: string) => s.toLowerCase()

export const isEmpty = (f: Filter): boolean => !f.tags.length && !f.statuses.length && !f.star

/** does the note pass the filter? */
export function matches(n: Note, f: Filter): boolean {
  if (f.star && !n.star) return false
  if (f.statuses.length && !f.statuses.includes(n.status ?? "none")) return false
  if (!f.tags.length) return true
  const want = new Set(f.tags.map(low))
  return parseTags(n.body).some((t) => want.has(low(t)))
}

export const applyFilter = (notes: Note[], f: Filter): Note[] => (isEmpty(f) ? notes : notes.filter((n) => matches(n, f)))

/** sessions keep their boundaries from all the day's notes; each keeps only its matching notes (`total` = all of them,
 *  for "5 of 11 notes"), and the ones left without a note go */
export function filterSessionsBy(ss: Session[], f: Filter): (Session & { total?: number })[] {
  if (isEmpty(f)) return ss
  return ss.map((s) => ({ ...s, notes: applyFilter(s.notes, f), total: s.notes.length })).filter((s) => s.notes.length > 0)
}

/** Tags mode: with tags in the filter only those tags' cards; each card keeps only the notes that pass the rest of it */
export function filterTagGroupsBy(groups: TagGroup[], f: Filter): TagGroup[] {
  if (isEmpty(f)) return groups
  const rest: Filter = { ...f, tags: [] }
  const out: TagGroup[] = []
  for (const g of filterTagGroups(groups, f.tags)) {
    const notes = applyFilter(g.notes, rest)
    if (notes.length) out.push(notes.length === g.notes.length ? g : { ...g, notes, counts: statusCounts(notes) })
  }
  return out
}

/** the same filter, whatever the order or the tags' case */
export function sameFilter(a: Filter, b: Filter): boolean {
  const set = (xs: string[]) => [...new Set(xs.map(low))].sort().join("\u0000")
  return a.star === b.star && set(a.tags) === set(b.tags) && set(a.statuses) === set(b.statuses)
}

export function toggleTag(f: Filter, tag: string): Filter {
  const k = low(tag)
  return { ...f, tags: f.tags.some((t) => low(t) === k) ? f.tags.filter((t) => low(t) !== k) : [...f.tags, tag] }
}
export function toggleStatus(f: Filter, s: StatusPick): Filter {
  const on = f.statuses.includes(s)
  return { ...f, statuses: on ? f.statuses.filter((x) => x !== s) : STATUS_PICKS.filter((x) => x === s || f.statuses.includes(x)) }
}

/** a filter from storage or from the server: only what is known, tags as strings (once each) */
export function cleanFilter(x: unknown): Filter {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>
  const tags: string[] = []
  for (const t of Array.isArray(o.tags) ? o.tags : []) {
    if (typeof t !== "string") continue
    const s = t.trim().replace(/^#/, "").slice(0, MAX_NAME)
    if (s && !tags.some((x) => low(x) === low(s))) tags.push(s)
    if (tags.length === MAX_TAGS) break
  }
  const st = Array.isArray(o.statuses) ? o.statuses : []
  return { tags, statuses: STATUS_PICKS.filter((s) => st.includes(s)), star: o.star === true }
}

/** a picture with only what is known; null = none */
export function cleanPicture(x: unknown): ViewPicture | null {
  if (!x || typeof x !== "object") return null
  const o = x as Record<string, unknown>, out: ViewPicture = {}
  const file = cleanFiles([o.file])[0]
  const emoji = typeof o.emoji === "string" ? oneEmoji(o.emoji) : null
  if (file) out.file = file
  if (emoji) out.emoji = emoji
  if (typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color)) out.color = o.color.toUpperCase()
  return Object.keys(out).length ? out : null
}

/** a view from storage or the server, or null when it is not one */
export function cleanView(id: string, x: unknown): View | null {
  if (!id || !x || typeof x !== "object") return null
  const o = x as Record<string, unknown>
  const name = typeof o.name === "string" ? o.name.trim().slice(0, MAX_NAME) : ""
  const updated = typeof o.updated === "number" && isFinite(o.updated) ? o.updated : 0
  const order = typeof o.order === "number" && isFinite(o.order) ? o.order : 0
  const v: View = { id, name, filter: cleanFilter(o.filter), order, updated }
  if ((DATE_SPANS as readonly unknown[]).includes(o.span)) v.span = o.span as Span
  if (o.picture !== undefined) v.picture = cleanPicture(o.picture)
  if (typeof o.pinned === "boolean") v.pinned = o.pinned
  if (typeof o.tucked === "boolean") v.tucked = o.tucked
  if (o.deleted === true) v.deleted = true
  return v.deleted || name ? v : null
}

const CHAT_FIELDS = ["picture", "pinned", "tucked"] as const
/** the view with the chat's fields it does not mention taken from `from` (the same view when there are none) */
function withChat(v: View, from: View): View {
  const more = CHAT_FIELDS.filter((k) => v[k] === undefined && from[k] !== undefined)
  return more.length ? { ...v, ...Object.fromEntries(more.map((k) => [k, from[k]])) } : v
}
/** a view that came from the server: what to keep (null = the one here is as new or newer: it stays). Its picture, pin and
 *  "tucked away" are kept from the one here when the row does not mention them: an older app, and a server that does not
 *  know the fields yet, leave them out without meaning to take them off */
export function mergeView(local: View | undefined, id: string, remote: unknown): View | null {
  const v = cleanView(id, remote)
  if (!v) return null
  if (!local) return v
  // our own version back from the server, with a picture or pin set on another device that this one had not heard of
  if (local.updated === v.updated && !local.deleted) {
    const more = withChat(local, v)
    return more === local ? null : more
  }
  return local.updated >= v.updated ? null : withChat(v, local)
}

/** tucked away and kept at the top exclude each other (EV0-144): tucking takes the pin off, a pin brings the chat back.
 *  What a change of either means for both */
export function placed(v: View, patch: { pinned?: boolean; tucked?: boolean }): { pinned?: boolean; tucked?: boolean } {
  if (patch.tucked) return { tucked: true, pinned: false }
  const tucked = patch.tucked ?? (patch.pinned !== undefined && v.tucked ? false : undefined)
  return { ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}), ...(tucked !== undefined ? { tucked } : {}) }
}

/** the views to show, in their order (deleted ones left out) */
export const liveViews = (views: View[]): View[] =>
  views.filter((v) => !v.deleted).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))

export const nextOrder = (views: View[]): number => Math.max(-1, ...liveViews(views).map((v) => v.order)) + 1

/** one place up (-1) or down (+1): the views whose order changes, with `t` as their time (none at either end) */
export function moveView(views: View[], id: string, dir: -1 | 1, t: number): View[] {
  const list = liveViews(views)
  const i = list.findIndex((v) => v.id === id), j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return []
  ;[list[i], list[j]] = [list[j], list[i]]
  return list.flatMap((v, k) => (v.order === k ? [] : [{ ...v, order: k, updated: t }]))
}

/** the view with this span remembered (the same view when it already is) */
export const withSpan = (v: View, span: Span, t: number): View => (v.span === span ? v : { ...v, span, updated: t })

/** a name for a new view: different from the ones there are ("Trading 2") */
export function uniqueName(name: string, views: View[]): string {
  const base = name.trim().slice(0, MAX_NAME) || "View"
  const taken = new Set(liveViews(views).map((v) => low(v.name)))
  if (!taken.has(low(base))) return base
  for (let i = 2; ; i++) if (!taken.has(low(`${base} ${i}`))) return `${base} ${i}`
}

/** the words a filter is told with */
export type Words = { status: Record<Status, string>; none: string; important: string }

/** one line saying what is in it: "B点 · Risk · scanner", "To do · Doing", "★ Important" */
export function summary(f: Filter, w: Words): string {
  return [...f.tags, ...f.statuses.map((s) => (s === "none" ? w.none : w.status[s])), ...(f.star ? [`★ ${w.important}`] : [])].join(" · ")
}

/** the name a new view is offered: its tags (the first three), else its statuses, else "Important" */
export function suggestName(f: Filter, w: Words): string {
  if (f.tags.length) return f.tags.slice(0, 3).join(" · ").slice(0, MAX_NAME)
  if (f.statuses.length) return f.statuses.map((s) => (s === "none" ? w.none : w.status[s])).join(" · ")
  return f.star ? w.important : ""
}

/** the pieces of a filter as chips: tags first, then statuses, then the star */
export type Piece = { key: string; label: string; tag?: string }
export function pieces(f: Filter, w: Words): Piece[] {
  return [
    ...f.tags.map((t) => ({ key: `t:${low(t)}`, label: t, tag: t })),
    ...f.statuses.map((s) => ({ key: `s:${s}`, label: s === "none" ? w.none : w.status[s] })),
    ...(f.star ? [{ key: "star", label: `★ ${w.important}` }] : []),
  ]
}

/** the filter kept from before views (a list of tags) or the new one */
export function storedFilter(json: string | null, oldTags: string | null): Filter {
  try {
    if (json) return cleanFilter(JSON.parse(json))
    const t = oldTags ? JSON.parse(oldTags) : []
    return Array.isArray(t) ? cleanFilter({ tags: t }) : NO_FILTER
  } catch {
    return NO_FILTER
  }
}
