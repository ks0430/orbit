/**
 * The Files tab, the pure part (unit-tested in gallery.test.ts): every picture and file of the notes the view lets
 * through, across all dates, as one list of items. Which kind (All · Pictures · Files), which way (newest or oldest
 * first), the search words (a note's words or the file's own name), grouped by the note's day, and a page of them at a
 * time. Nothing here is stored: it is worked out from the notes each time (they already carry `files`).
 */
import { endingOf, isPicture } from "./files"
import { dayKey, firstLine, parseTags, shownAt, startOfDay, stripTrailingTags, type Note, type NoteFile } from "./notes"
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
 *  order. `q`: only those whose note's words or own name hold it. `when`: where a note stands (a chat: when it was said) */
export function gather(notes: readonly Note[], q = "", when: (n: Note) => number = shownAt): Item[] {
  const s = q.trim().toLowerCase()
  const out: Item[] = []
  for (const n of notes) {
    if (n.deleted || !n.files?.length) continue
    const all = s && wordsHave(n, s)
    const pics = n.files.filter(isPicture).length, rest = n.files.length - pics
    const at = when(n)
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

// ---- the files of one chat (EV0-155): by type and by tag ----
/** the types a chat's files are told apart by, in the order of the row */
export const FILE_TYPES = ["pictures", "pdf", "word", "excel", "slides", "text", "audio", "video", "zip", "other"] as const
export type FileType = (typeof FILE_TYPES)[number]
export type ChatKind = "all" | FileType
export const isChatKind = (v: unknown): v is ChatKind => v === "all" || (FILE_TYPES as readonly unknown[]).includes(v)

const ENDINGS: Record<Exclude<FileType, "pictures" | "other">, string> = {
  pdf: "pdf",
  word: "doc docx docm dot dotx odt rtf pages",
  excel: "xls xlsx xlsm xlsb xltx ods csv tsv numbers",
  slides: "ppt pptx pptm pps ppsx odp key",
  text: "txt text md markdown log json xml yaml yml html htm",
  audio: "mp3 m4a wav aac ogg oga opus flac aif aiff amr",
  video: "mp4 m4v mov webm mkv avi mpg mpeg 3gp",
  zip: "zip rar 7z tar gz tgz bz2 xz",
}
const TYPE_OF = new Map(Object.entries(ENDINGS).flatMap(([k, v]) => v.split(" ").map((e) => [e, k as FileType] as const)))
/** by the content type, for a name whose ending says nothing; the first that fits */
const BY_TYPE: [RegExp, FileType][] = [
  [/^application\/pdf$/, "pdf"],
  [/msword|wordprocessing|opendocument\.text|rtf/, "word"],
  [/ms-excel|spreadsheet|\/csv$|tab-separated/, "excel"],
  [/powerpoint|presentation/, "slides"],
  [/^audio\//, "audio"],
  [/^video\//, "video"],
  [/zip|compressed|x-tar$|x-rar|vnd\.rar/, "zip"],
  [/^text\/|\/(json|xml)$/, "text"],
]
/** what type a file counts as: a picture where it is drawn as one, else by its ending, else by its content type */
export function fileType(f: Pick<NoteFile, "name" | "type">): FileType {
  if (isPicture(f)) return "pictures"
  return TYPE_OF.get(endingOf(f.name)) ?? BY_TYPE.find(([r]) => r.test(f.type))?.[1] ?? "other"
}

/** what a chat's files are narrowed by: one type; any of the tags, or (`untagged`) no tag besides the chat's own */
export type ChatFilter = { kind: ChatKind; tags: string[]; untagged: boolean }
export const ALL_FILES: ChatFilter = { kind: "all", tags: [], untagged: false }
export const narrows = (f: ChatFilter): boolean => f.kind !== "all" || f.untagged || f.tags.length > 0
const low = (s: string) => s.toLowerCase()
/** the filter with this tag on or off */
export const withTag = (f: ChatFilter, tag: string): ChatFilter => {
  const tags = f.tags.filter((t) => low(t) !== low(tag))
  return { ...f, tags: tags.length < f.tags.length ? tags : [...f.tags, tag] }
}

/** the chat's own tags (lower case): those it shows that every one of its notes has, so they tell nothing apart */
export function ownTags(shows: readonly string[], notes: readonly Note[]): Set<string> {
  let own = shows.map(low)
  if (own.length < 2) return new Set(own) // its only tag: that is what put the notes there
  for (const n of notes) {
    if (!own.length) break
    const has = new Set(parseTags(n.body).map(low))
    own = own.filter((t) => has.has(t))
  }
  return new Set(own)
}
/** a note's tags besides the chat's own */
export const otherTags = (n: Note, own: ReadonlySet<string>): string[] => parseTags(n.body).filter((t) => !own.has(low(t)))

export type ChatFiles = {
  items: Item[]
  /** All, then the types that are there under the chosen tags (the chosen one always) */
  kinds: { kind: ChatKind; n: number }[]
  /** the tags on the files' notes, the most used first, with their number in the chosen type; one without any there is
   *  left out, unless it is chosen */
  tags: { tag: string; n: number; on: boolean }[]
  /** files whose note has no other tag, in the chosen type */
  untagged: number
}
/** a chat's files through its filter, with the numbers on the chips: the types' follow the tags, the tags' follow the type */
export function chatFiles(all: readonly Item[], own: ReadonlySet<string>, f: ChatFilter): ChatFiles {
  const want = new Set(f.tags.map(low)), any = want.size > 0 || f.untagged
  const items: Item[] = [], kinds = new Map<FileType, number>(), tags = new Map<string, { tag: string; n: number; all: number }>()
  const ofNote = new Map<Note, string[]>()
  let inTags = 0, untagged = 0
  for (const it of all) {
    let mine = ofNote.get(it.note)
    if (!mine) ofNote.set(it.note, (mine = otherTags(it.note, own)))
    const type = fileType(it.file), typed = f.kind === "all" || f.kind === type
    for (const t of mine) {
      const e = tags.get(low(t)) ?? { tag: t, n: 0, all: 0 }
      e.all++
      if (typed) e.n++
      tags.set(low(t), e)
    }
    if (!mine.length && typed) untagged++
    if (any && !(mine.length ? mine.some((t) => want.has(low(t))) : f.untagged)) continue
    inTags++
    kinds.set(type, (kinds.get(type) ?? 0) + 1)
    if (typed) items.push(it)
  }
  for (const t of f.tags) if (!tags.has(low(t))) tags.set(low(t), { tag: t, n: 0, all: 0 })
  return {
    items, untagged,
    kinds: [{ kind: "all", n: inTags }, ...FILE_TYPES.filter((k) => kinds.has(k) || k === f.kind).map((k) => ({ kind: k, n: kinds.get(k) ?? 0 }))],
    tags: [...tags].map(([k, e]) => ({ ...e, on: want.has(k) })).filter((e) => e.n > 0 || e.on).sort((a, b) => b.all - a.all || (low(a.tag) < low(b.tag) ? -1 : 1)).map(({ tag, n, on }) => ({ tag, n, on })),
  }
}
