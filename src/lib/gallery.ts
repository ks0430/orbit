/**
 * The Files tab, the pure part (unit-tested in gallery.test.ts): every picture and file of the notes the view lets
 * through, across all dates, as one list of items. Which kind (All · Pictures · Files), which way (newest or oldest
 * first), the search words (a note's words or the file's own name), grouped by the note's day, and a page of them at a
 * time. Nothing here is stored: it is worked out from the notes each time (they already carry `files`).
 */
import { isPicture } from "./files"
import { dayKey, firstLine, shownAt, startOfDay, stripTrailingTags, type Note, type NoteFile } from "./notes"
import { plain } from "./rich"

export type FileKind = "all" | "pictures" | "files"
export const FILE_KINDS: readonly FileKind[] = ["all", "pictures", "files"]
export const isFileKind = (v: unknown): v is FileKind => typeof v === "string" && (FILE_KINDS as readonly string[]).includes(v)
export type FileOrder = "new" | "old"
export const isFileOrder = (v: unknown): v is FileOrder => v === "new" || v === "old"
/** so many tiles at first, and so many more each time the page reaches its end */
export const FILES_PAGE = 40

/** one picture or file, with the note it is on */
export type Item = {
  file: NoteFile
  note: Note
  /** when the note stands on the timeline (ms) */
  at: number
  picture: boolean
  /** its note's other pictures (a picture) or files (a file): "2 more in this note" */
  others: number
}

/** does a note's words hold `q` (lower case, trimmed)? */
const wordsHave = (n: Note, q: string) => n.body.toLowerCase().includes(q) || plain(n.body).toLowerCase().includes(q)

/** every picture and file of these notes (the deleted ones left out), newest note first; inside a note in its own
 *  order. `q`: only those whose note's words or own name hold it */
export function gather(notes: readonly Note[], q = ""): Item[] {
  const s = q.trim().toLowerCase()
  const out: Item[] = []
  for (const n of notes) {
    if (n.deleted || !n.files?.length) continue
    const all = s && wordsHave(n, s)
    const pics = n.files.filter(isPicture).length, rest = n.files.length - pics
    const at = shownAt(n)
    for (const f of n.files) {
      if (s && !all && !f.name.toLowerCase().includes(s)) continue
      const picture = isPicture(f)
      out.push({ file: f, note: n, at, picture, others: (picture ? pics : rest) - 1 })
    }
  }
  return sortItems(out, "new")
}

/** newest or oldest note first (the same moment: by the note's id, so the order never jumps); a note's own files keep
 *  their order either way */
export function sortItems(items: readonly Item[], order: FileOrder): Item[] {
  const pos = new Map<Item, number>()
  items.forEach((it, i) => pos.set(it, it.note.files?.indexOf(it.file) ?? i))
  const dir = order === "new" ? -1 : 1
  return [...items].sort((a, b) => (a.at - b.at) * dir || (a.note.id < b.note.id ? -dir : a.note.id > b.note.id ? dir : 0) || pos.get(a)! - pos.get(b)!)
}

/** how many there are of each kind */
export function counts(items: readonly Item[]): Record<FileKind, number> {
  const pictures = items.filter((i) => i.picture).length
  return { all: items.length, pictures, files: items.length - pictures }
}

export const ofKind = (items: readonly Item[], kind: FileKind): Item[] => (kind === "all" ? [...items] : items.filter((i) => i.picture === (kind === "pictures")))

/** a day of the page: its pictures (tiles) and its other files (a short list under them) */
export type FileDay = { key: string; day: number; pictures: Item[]; files: Item[] }

/** the items by the day their note stands on, in the order given */
export function byDay(items: readonly Item[]): FileDay[] {
  const out: FileDay[] = []
  const at = new Map<string, FileDay>()
  for (const it of items) {
    const key = dayKey(it.at)
    let d = at.get(key)
    if (!d) { d = { key, day: startOfDay(it.at), pictures: [], files: [] }; at.set(key, d); out.push(d) }
    ;(it.picture ? d.pictures : d.files).push(it)
  }
  return out
}

/** the first `shown` items, as days */
export const page = (items: readonly Item[], shown: number): FileDay[] => byDay(items.slice(0, Math.max(0, shown)))

/** how many tiles fit a row `width` wide: about `side` px each (at least `min`, at most `max`), `gap` between them */
export function columns(width: number, side: number, gap: number, min = 2, max = 12): number {
  if (!(width > 0)) return min
  return Math.max(min, Math.min(max, Math.floor((width + gap) / (side + gap))))
}

/** a note beside its picture: its first line as a title, and the words after it (no trailing tags: they show as chips) */
export function noteWords(n: Note): { title: string; rest: string } {
  const title = firstLine(n.body)
  const lines = plain(stripTrailingTags(n.body)).split("\n").map((l) => l.trim())
  const first = lines.findIndex(Boolean)
  return { title, rest: first < 0 ? "" : lines.slice(first + 1).filter(Boolean).join("\n") }
}
