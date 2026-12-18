/** a note's options (pure; the strip itself is ui/NoteTray, the phones' sheet ui/NoteSheet): which of the two they come
 *  as, the tags on offer, and whether a change would take the note away from the place it was picked at */
import { matchesFilter, parseTags, type Note } from "./notes"

/** where a note is drawn: a note can stand under several tags, so its options belong to one `key` */
export type Place = {
  key: string
  /** Tags view: the group's tag (null = "No tag"); finished notes are folded away there */
  group?: string | null
}

/** do the options come as a sheet from the bottom? On phones (`phone` = the narrow layout, ui/compact) and always in the
 *  apps; a wide browser window keeps the strip that floats over the notes */
export const asSheet = (phone: boolean, os: string): boolean => phone || os !== "web"

const low = (t: string) => t.toLowerCase()

/** `shown` with the tags of `more` it does not have yet at the end. Nothing moves under the finger while the tray is open:
 *  the order stays, only a brand-new tag joins */
export const keepOrder = (shown: string[], more: string[]): string[] => {
  const has = new Set(shown.map(low))
  const added = more.filter((t) => !has.has(low(t)))
  return added.length ? [...shown, ...added] : shown
}

/** the tags on offer when the tray opens: the note's own first, then the recent ones */
export const trayTags = (own: string[], recent: string[], max = 12): string[] => keepOrder(own, recent).slice(0, Math.max(max, own.length))

/** after this change, is the note still drawn at the same place? */
export function staysPut(before: Note, after: Note, place: Place, filter: string[]): boolean {
  if (!matchesFilter(after, filter)) return false
  if (place.group === undefined) return true
  const tags = parseTags(after.body).map(low)
  if (place.group === null ? tags.length > 0 : !tags.includes(low(place.group))) return false
  return (before.status === "done") === (after.status === "done")
}

/** where the options pop up, in the notes' area: its usual place is just above the writing box (null). If it would
 *  cover its own note there, it stands right above that note instead, when there is room; a note too long for that keeps
 *  it at the bottom, over its lower part. Nothing in the list moves for it.
 *  `rowTop` / `rowBottom` = the note in the area, `areaH` = the area's height, `h` = the strip's, `gap` = under it */
export function stripTop(rowTop: number, rowBottom: number, areaH: number, h: number, gap: number): number | null {
  const usual = areaH - gap - h
  if (!(rowBottom > rowTop) || rowBottom <= usual - 6) return null
  const above = rowTop - h - 8
  return above >= 4 ? above : null
}
