/**
 * Files and pictures on a note, the pure part (unit-tested in files.test.ts): what a note keeps of each, its limits,
 * the words shown for it, and the sums for shrinking a picture. The same rules as the API (api/lambda_function.py:
 * _files, _safe_name), which cleans whatever it is sent once more.
 * Choosing, shrinking and sending: lib/fileIO; the addresses to read them from: lib/fileLinks.
 */
import type { NoteFile } from "./notes"

export type { NoteFile }

/** at most this many on one note */
export const FILES_MAX = 10
/** one file, as it is sent (a picture: after it was made smaller) */
export const FILE_MAX_BYTES = 25 * 1024 * 1024
export const THUMB_MAX_BYTES = 300 * 1024
export const NAME_MAX = 120
/** a picture's long side after shrinking, and the side of its small square */
export const PICTURE_MAX = 2000
export const THUMB_SIDE = 400
/** the long side of a photo while a part of it is chosen (lib/fileIO: openPhoto) */
export const SHOT_MAX = 3000
/** pictures shown in a note before "+N" */
export const SQUARES_MAX = 3

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,62}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,62}$/
const HEX = "0123456789abcdef"

/** a new file's id: a random uuid (v4) */
export function fileId(random: () => number = Math.random): string {
  const c = typeof globalThis !== "undefined" ? (globalThis as { crypto?: { randomUUID?: () => string } }).crypto : undefined
  if (random === Math.random && c?.randomUUID) return c.randomUUID()
  let out = ""
  for (let i = 0; i < 36; i++) out += i === 8 || i === 13 || i === 18 || i === 23 ? "-" : i === 14 ? "4" : i === 19 ? HEX[8 + Math.floor(random() * 4)] : HEX[Math.floor(random() * 16)]
  return out
}
export const isFileId = (v: unknown): v is string => typeof v === "string" && ID.test(v)

/** a file's name as it is kept: no folders, no control or invisible characters, at most NAME_MAX characters (the ending
 *  stays), never empty. Cleaning a clean name changes nothing */
export function safeName(v: unknown): string {
  let s = typeof v === "string" ? v.replace(/\\/g, "/") : ""
  s = s.slice(s.lastIndexOf("/") + 1).replace(/[\p{C}\u2028\u2029]/gu, "").normalize("NFC")
  const trim = (x: string) => x.replace(/^[ .]+|[ .]+$/g, "")
  s = trim(s)
  const chars = [...s]
  if (chars.length > NAME_MAX) {
    const dot = s.lastIndexOf("."), ext = dot > 0 ? [...s.slice(dot + 1)] : []
    s = trim(ext.length > 0 && ext.length <= 16 ? [...s.slice(0, dot)].slice(0, NAME_MAX - ext.length - 1).join("") + "." + ext.join("") : chars.slice(0, NAME_MAX).join(""))
  }
  if (!s) return "file"
  return s.toLowerCase() === "thumb.jpg" ? "_" + [...s].slice(0, NAME_MAX - 1).join("") : s
}

/** a content type without parameters, lower case; anything odd is the neutral one */
export function cleanType(v: unknown): string {
  const s = typeof v === "string" ? v.trim().toLowerCase() : ""
  return MIME.test(s) ? s : "application/octet-stream"
}

const whole = (v: unknown, most: number): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= most ? v : null)

/** a note's files with only what we know: a valid id (once), a name, a size; at most FILES_MAX. Anything else is dropped */
export function cleanFiles(v: unknown): NoteFile[] {
  const out: NoteFile[] = [], seen = new Set<string>()
  for (const f of Array.isArray(v) ? v : []) {
    if (!f || typeof f !== "object" || Array.isArray(f)) continue
    const { id, name, type, size, w, h, thumb } = f as Record<string, unknown>
    const bytes = whole(size, FILE_MAX_BYTES)
    if (!isFileId(id) || seen.has(id) || bytes == null || typeof name !== "string") continue
    seen.add(id)
    const item: NoteFile = { id, name: safeName(name), type: cleanType(type), size: bytes }
    const pw = whole(w, 100000), ph = whole(h, 100000)
    if (pw && ph) { item.w = pw; item.h = ph }
    if (thumb === true) item.thumb = true
    out.push(item)
    if (out.length === FILES_MAX) break
  }
  return out
}

/** the same files in the same order? (what counts as a change to a note) */
export const sameFiles = (a?: NoteFile[], b?: NoteFile[]): boolean => (a ?? []).map((f) => f.id).join() === (b ?? []).map((f) => f.id).join()

// ---- what kind of file ----
/** a name's ending, lower case, without the dot ("" = none) */
export const endingOf = (name: string): string => { const i = name.lastIndexOf("."); return i > 0 ? name.slice(i + 1).toLowerCase() : "" }
const ext = endingOf
const PICTURE = /^image\/(jpeg|png|gif|webp|avif|bmp|svg\+xml)$/
/** by its ending, when the device gave no type */
const BY_EXT: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml", heic: "image/heic", heif: "image/heif",
  pdf: "application/pdf", txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json", zip: "application/zip",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp4: "video/mp4", mov: "video/quicktime", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav",
}
/** the type to keep for a chosen file: the device's own, else by the name's ending */
export const typeOf = (name: string, given?: string): string => {
  const t = cleanType(given)
  return t !== "application/octet-stream" ? t : BY_EXT[ext(name)] ?? t
}

// ---- HEIC (an iPhone's photos) ----
const HEIC = /^image\/hei[cf](-sequence)?$/
/** an iPhone photo (HEIC/HEIF), by its type or its name's ending */
export const isHeic = (f: { name?: string; type: string }): boolean => HEIC.test(f.type) || (!!f.name && /^hei[cf]$/.test(ext(f.name)))

/** does this device draw a HEIC picture itself? Apple's do: the iPhone app (`os` "ios"), and on the web every browser
 *  on an iPhone or iPad from iOS 17 and Safari 17 on a Mac. Chrome, Firefox, Edge elsewhere and Android do not */
export function drawsHeic(os: string, ua = ""): boolean {
  if (os === "ios") return true
  if (os !== "web") return false
  const ios = /\b(iPhone|iPad|iPod)\b.*? OS (\d+)_/.exec(ua)
  if (ios) return Number(ios[2]) >= 17
  const mac = /Macintosh/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android/.test(ua) && /Version\/(\d+)[.\d]* .*Safari/.exec(ua)
  return !!mac && Number(mac[1]) >= 17 // an iPad that asks for the Mac page says the same
}
let heicHere = false
/** set once at the start (lib/fileIO): this device draws HEIC, so a HEIC file already on a note shows as a picture */
export const setDrawsHeic = (v: boolean) => { heicHere = v }

/** shown as a picture (a square in the note, the full-screen viewer)? Only kinds every browser and the apps can draw;
 *  a HEIC photo also where this device draws it (setDrawsHeic), else it is a file. New HEIC photos go up as JPEGs */
export const isPicture = (f: Pick<NoteFile, "type"> & { name?: string }): boolean => PICTURE.test(f.type) || (heicHere && isHeic(f))

/** what goes up for a chosen file: "file" = its own bytes; "picture" = read as a picture (a small square, maybe made
 *  smaller); "jpeg" = read and always turned into a JPEG, a HEIC photo (if it cannot be read here: a file, as it is) */
export const uploadAs = (f: { name: string; type: string }): "file" | "picture" | "jpeg" =>
  isHeic(f) ? "jpeg" : PICTURE.test(f.type) ? "picture" : "file"

/** a picture that goes up as it is, never through the canvas: GIF (it may move) and SVG (it has no pixels) */
export const keepsAsIs = (type: string): boolean => type === "image/gif" || type === "image/svg+xml"

/** "PDF", "DOCX", "JPG": the ending in capitals, else something from the type, else "FILE" */
export function kindText(f: Pick<NoteFile, "name" | "type">): string {
  const e = ext(f.name)
  if (e && e.length <= 5 && /^[a-z0-9]+$/.test(e)) return (e === "jpeg" ? "jpg" : e).toUpperCase()
  const sub = f.type.split("/")[1] ?? ""
  const short = sub.replace(/^(x-|vnd\.)/, "").split(/[.+-]/)[0]
  return short && short !== "octet" && short.length <= 5 ? short.toUpperCase() : "FILE"
}

/** "212 KB", "1.4 MB", "25 MB": at most one decimal, and none from 10 up */
export function sizeText(bytes: number): string {
  if (!(bytes >= 0)) return ""
  if (bytes < 1000) return `${Math.round(bytes)} B`
  const units = ["KB", "MB", "GB"]
  let v = bytes / 1024, i = 0
  while (v >= 999.5 && i < units.length - 1) { v /= 1024; i++ }
  const s = v < 9.95 && i > 0 ? v.toFixed(1).replace(/\.0$/, "") : String(Math.max(1, Math.round(v)))
  return `${s} ${units[i]}`
}

/** "PDF · 212 KB" */
export const fileLine = (f: Pick<NoteFile, "name" | "type" | "size">): string => `${kindText(f)} · ${sizeText(f.size)}`

/** a note's files in the two ways they show: pictures (squares), and the rest (chips) */
export function splitFiles(files: NoteFile[] | undefined): { pictures: NoteFile[]; others: NoteFile[] } {
  const pictures: NoteFile[] = [], others: NoteFile[] = []
  for (const f of files ?? []) (isPicture(f) ? pictures : others).push(f)
  return { pictures, others }
}

/** how many squares a note shows for `n` pictures, and the "+N" on the last one (0 = none) */
export function squares(n: number, max = SQUARES_MAX): { shown: number; more: number } {
  const shown = Math.max(0, Math.min(n, max))
  return { shown, more: Math.max(0, n - shown) }
}

// ---- limits ----
export type Refused = { tooBig: string[]; tooMany: number }
/** which of the chosen files may join a note that has `have` already: those within the size limit, as many as there
 *  is room for; the rest by name (too big) and count (too many). `known` = sizes are final (false for pictures that
 *  will be made smaller first: they are checked again afterwards) */
export function admit<T extends { name: string; size: number }>(have: number, chosen: T[], shrinks: (f: T) => boolean = () => false): { ok: T[] } & Refused {
  const ok: T[] = [], tooBig: string[] = []
  let tooMany = 0
  for (const f of chosen) {
    if (!shrinks(f) && f.size > FILE_MAX_BYTES) tooBig.push(f.name)
    else if (have + ok.length >= FILES_MAX) tooMany++
    else ok.push(f)
  }
  return { ok, tooBig, tooMany }
}

// ---- shrinking a picture ----
/** the size to draw a picture at: its long side at most `max`, the shape kept, never enlarged, never under 1 px */
export function fit(w: number, h: number, max = PICTURE_MAX): { w: number; h: number; k: number } {
  const long = Math.max(w, h)
  if (!(w > 0 && h > 0) || long <= max) return { w: Math.max(1, Math.round(w) || 1), h: Math.max(1, Math.round(h) || 1), k: 1 }
  const k = max / long
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), k }
}

/** the small square: the middle of the picture (`sx`, `sy`, `side` in its own px), drawn `out` px wide (never enlarged) */
export function thumbCrop(w: number, h: number, side = THUMB_SIDE): { sx: number; sy: number; side: number; out: number } {
  const s = Math.max(1, Math.min(w, h))
  return { sx: Math.max(0, Math.round((w - s) / 2)), sy: Math.max(0, Math.round((h - s) / 2)), side: s, out: Math.max(1, Math.min(side, Math.round(s))) }
}

/** a picture made smaller is a JPEG: its name says so ("scan.png" → "scan.jpg") */
export function jpegName(name: string): string {
  const i = name.lastIndexOf(".")
  return /\.jpe?g$/i.test(name) ? name : `${i > 0 ? name.slice(0, i) : name}.jpg`
}

/** a pasted picture has no name of its own ("image.png" from every browser): "Pasted 2026-12-15 12.00.05.png" */
export function pastedName(type: string, t: number): string {
  const d = new Date(t), p = (n: number) => String(n).padStart(2, "0")
  const e = Object.entries(BY_EXT).find(([, v]) => v === type)?.[0] ?? "png"
  return `Pasted ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.${e === "jpeg" ? "jpg" : e}`
}
