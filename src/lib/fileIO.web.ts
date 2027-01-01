/**
 * Web: choosing files, making pictures smaller on the device, and sending them to the account's file store.
 * A picture is drawn on a canvas at no more than PICTURE_MAX px on its long side and kept as a JPEG, with a small
 * square of it for the list; a GIF, an SVG and a PNG with see-through parts go up as they are, and so does a picture
 * that is small already. Anything else goes up unchanged. The API signs an address for exactly this size and type
 * (lib/files.ts has the limits); the bytes go straight from the browser to the store.
 * Without an account (the demo, notes on this device only) nothing is sent: the file stays in this page's memory.
 */
import { config } from "./config"
import { cleanType, drawsHeic, FILE_MAX_BYTES, fit, isPicture, jpegName, keepsAsIs, PICTURE_MAX, safeName, setDrawsHeic, SHOT_MAX, THUMB_MAX_BYTES, thumbCrop, typeOf, uploadAs } from "./files"
import { filesSession, hasFileStore, keepLocal } from "./fileLinks"
import type { NoteFile } from "./notes"

export const CAN_ATTACH = true
// Safari (and every browser on an iPhone) draws HEIC: such a file on a note shows as a picture there
setDrawsHeic(typeof navigator !== "undefined" && drawsHeic("web", navigator.userAgent ?? ""))
export type Chosen = File
export type PickKind = "photos" | "camera" | "file"
/** why a file did not go up */
export type FileFault = "offline" | "auth" | "tooBig" | "setup" | "failed"
export class FileError extends Error {
  constructor(public fault: FileFault) { super(fault) }
}

// ---- choosing ----
let to: ((files: File[]) => void) | null = null
const ATTRS: Record<PickKind, Record<string, string>> = {
  photos: { accept: "image/*", multiple: "" },
  camera: { accept: "image/*", capture: "environment" },
  file: { multiple: "" },
}
function input(kind: PickKind): HTMLInputElement {
  let el = document.querySelector<HTMLInputElement>(`input[data-file-input="${kind}"]`)
  if (el) return el
  el = document.createElement("input")
  el.type = "file"
  for (const [k, v] of Object.entries(ATTRS[kind])) el.setAttribute(k, v)
  el.setAttribute("data-file-input", kind)
  el.setAttribute("aria-hidden", "true")
  el.tabIndex = -1
  el.style.display = "none"
  const me = el
  el.addEventListener("change", () => {
    const files = Array.from(me.files ?? [])
    me.value = "" // the same file can be chosen again
    if (files.length) to?.(files)
  })
  document.body.appendChild(el)
  return el
}
/** the three hidden choosers are on the page from the start (a phone's browser only opens one that is) */
export const readyPickers = () => { for (const k of Object.keys(ATTRS) as PickKind[]) input(k) }
/** open the device's chooser; what is chosen goes to `sink` (must be called from a tap or a key) */
export function pick(kind: PickKind, sink: (files: File[]) => void) {
  to = sink
  input(kind).click()
}

// ---- pictures ----
const typed = (f: File) => typeOf(f.name, f.type)
/** will it be made smaller before it goes up? (then its size on disk is not what counts) */
export const shrinks = (f: File): boolean => uploadAs({ name: f.name, type: typed(f) }) !== "file" && !keepsAsIs(typed(f))
/** something to show while it goes up (to be let go with dropPreview) */
export const previewOf = (f: File): string | undefined => (isPicture({ type: typed(f) }) ? URL.createObjectURL(f) : undefined)
export const dropPreview = (url?: string) => { if (url) URL.revokeObjectURL(url) }

async function decode(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally { URL.revokeObjectURL(url) }
}
const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c }
const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), "image/jpeg", q))

/** does the picture have see-through parts? (looked at on a small copy) */
function seeThrough(img: HTMLImageElement): boolean {
  const { w, h } = fit(img.naturalWidth, img.naturalHeight, 160)
  const g = canvas(w, h).getContext("2d", { willReadFrequently: true })!
  g.drawImage(img, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h).data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true
  return false
}

type Ready = { blob: Blob; name: string; type: string; w?: number; h?: number; thumb?: Blob }
/** small enough already: such a picture keeps its own bytes (a screenshot stays as sharp as it was) */
const SMALL = 1024 * 1024

/** what goes up for a chosen file */
export async function prepare(file: File): Promise<Ready> {
  const type = typed(file), name = safeName(file.name)
  const asIs: Ready = { blob: file, name, type }
  const as = uploadAs({ name, type }), heic = as === "jpeg"
  if (as === "file") return asIs
  let img: HTMLImageElement
  try { img = await decode(file) } catch { return heic ? asIs : { ...asIs, type: type === "image/svg+xml" ? type : "application/octet-stream" } } // not a picture this browser can read: a file (a HEIC one keeps its type)
  const nw = img.naturalWidth, nh = img.naturalHeight
  if (!nw || !nh) return asIs // an SVG without a size of its own
  // the small square, on a white ground
  let thumb: Blob | undefined
  try {
    const t = thumbCrop(nw, nh), c = canvas(t.out, t.out), g = c.getContext("2d")!
    g.fillStyle = "#fff"
    g.fillRect(0, 0, t.out, t.out)
    g.drawImage(img, t.sx, t.sy, t.side, t.side, 0, 0, t.out, t.out)
    thumb = await jpeg(c, 0.8)
    if (thumb.size > THUMB_MAX_BYTES) thumb = await jpeg(c, 0.5)
    if (thumb.size > THUMB_MAX_BYTES) thumb = undefined
  } catch { thumb = undefined }
  const size = fit(nw, nh, PICTURE_MAX)
  const own: Ready = heic ? asIs : { ...asIs, w: nw, h: nh, thumb } // a HEIC photo is never kept as it is: not every device draws it
  if (!heic && (keepsAsIs(type) || (size.k === 1 && file.size <= SMALL) || (type === "image/png" && seeThrough(img)))) return own
  try {
    const c = canvas(size.w, size.h), g = c.getContext("2d")!
    g.fillStyle = "#fff"
    g.fillRect(0, 0, size.w, size.h)
    g.drawImage(img, 0, 0, size.w, size.h)
    const blob = await jpeg(c, 0.85)
    if (!heic && size.k === 1 && blob.size >= file.size) return own // no smaller for it
    return { blob, name: safeName(jpegName(name)), type: "image/jpeg", w: size.w, h: size.h, thumb }
  } catch { return own }
}

// ---- a part of a photo (ui/chats/PhotoCrop) ----
/** a photo to choose a part of: the right way up, on a white ground, one still picture */
export type Shot = { uri: string; w: number; h: number; name: string }

/** open a chosen file, or the address of one that is kept; throws if it cannot be read here. An address is read past
 *  the browser's cache: a copy an <img> left there came without the store's CORS answer, and would be refused */
export async function openPhoto(src: File | string, name: string): Promise<Shot> {
  let file: Blob
  if (typeof src === "string") {
    const r = await fetch(src, { cache: "no-store" })
    if (!r.ok) throw new FileError("failed")
    file = await r.blob()
  } else file = src
  const img = await decode(file)
  const nw = img.naturalWidth, nh = img.naturalHeight
  if (!nw || !nh) throw new FileError("failed")
  const up = typeOf(name, file.type) === "image/svg+xml" ? Math.max(1, SHOT_MAX / 2 / Math.max(nw, nh)) : 1 // drawn, not made of pixels
  const { w, h } = fit(nw * up, nh * up, SHOT_MAX)
  const c = canvas(w, h), g = c.getContext("2d")!
  g.fillStyle = "#fff"
  g.fillRect(0, 0, w, h)
  g.drawImage(img, 0, 0, w, h)
  return { uri: URL.createObjectURL(await jpeg(c, 0.92)), w, h, name }
}
export const dropPhoto = (s: Shot) => dropPreview(s.uri)

/** the square `r` of it (lib/crop: cropRect) as a JPEG of its own */
export async function cropPhoto(s: Shot, r: { x: number; y: number; side: number; out: number }): Promise<File> {
  const img = new Image()
  img.src = s.uri
  await img.decode()
  const c = canvas(r.out, r.out), g = c.getContext("2d")!
  g.imageSmoothingQuality = "high"
  g.drawImage(img, r.x, r.y, r.side, r.side, 0, 0, r.out, r.out)
  return new File([await jpeg(c, 0.9)], jpegName(safeName(s.name)), { type: "image/jpeg" })
}

// ---- sending ----
function put(url: string, blob: Blob, type: string, on: (p: number) => void, stop?: AbortSignal): Promise<void> {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest()
    x.open("PUT", url)
    x.setRequestHeader("content-type", type)
    x.upload.onprogress = (e) => { if (e.lengthComputable) on(e.loaded / e.total) }
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : no(new FileError("failed")))
    x.onerror = x.ontimeout = () => no(new FileError(navigator.onLine === false ? "offline" : "failed"))
    x.onabort = () => no(new DOMException("stopped", "AbortError"))
    stop?.addEventListener("abort", () => x.abort())
    x.send(blob)
  })
}

async function send(r: Ready, id: string, on: (p: number) => void, stop?: AbortSignal): Promise<NoteFile> {
  const token = await filesSession.token().catch(() => null)
  if (!token) throw new FileError(navigator.onLine === false ? "offline" : "auth")
  let res: Response
  try {
    res = await fetch(`${config.api}/files/upload`, {
      method: "POST", signal: stop,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ files: [{ id, name: r.name, type: r.type, size: r.blob.size, ...(r.thumb ? { thumb: true, thumbSize: r.thumb.size } : {}) }] }),
    })
  } catch (e: any) {
    if (e?.name === "AbortError") throw e
    throw new FileError(navigator.onLine === false ? "offline" : "failed")
  }
  if (!res.ok) throw new FileError(res.status === 401 ? "auth" : res.status === 413 ? "tooBig" : res.status === 503 ? "setup" : "failed")
  const got: { id: string; name: string; type: string; size: number; url: string; thumbUrl?: string } = (await res.json()).files[0]
  // the picture is nearly all of the way; its small square the rest
  await put(got.url, r.blob, got.type, (p) => on(0.05 + p * (r.thumb ? 0.85 : 0.95)), stop)
  let thumb = false
  if (r.thumb && got.thumbUrl) {
    await put(got.thumbUrl, r.thumb, "image/jpeg", (p) => on(0.9 + p * 0.1), stop)
    thumb = true
  }
  return { id, name: got.name, type: got.type, size: got.size, ...(r.w && r.h ? { w: r.w, h: r.h } : {}), ...(thumb ? { thumb } : {}) }
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/** a chosen file becomes a note's file: made smaller if it is a picture, sent to the account's store (once more if that
 *  fails), and kept in this page's memory so it shows at once. `on` = how far it is, 0 to 1. Throws a FileError */
export async function attach(file: File, id: string, on: (p: number) => void, stop?: AbortSignal): Promise<NoteFile> {
  const account = hasFileStore()
  if (account && navigator.onLine === false) throw new FileError("offline")
  on(0.02)
  const r = await prepare(file)
  if (r.blob.size > FILE_MAX_BYTES || r.blob.size === 0) throw new FileError("tooBig")
  let out: NoteFile
  if (account) {
    try { out = await send(r, id, on, stop) } catch (e: any) {
      if (e?.name === "AbortError" || (e instanceof FileError && e.fault !== "failed")) throw e
      await wait(900)
      if (stop?.aborted) throw new DOMException("stopped", "AbortError")
      out = await send(r, id, on, stop)
    }
  } else out = { id, name: r.name, type: cleanType(r.type), size: r.blob.size, ...(r.w && r.h ? { w: r.w, h: r.h } : {}), ...(r.thumb ? { thumb: true } : {}) }
  keepLocal(id, URL.createObjectURL(r.blob), r.thumb ? URL.createObjectURL(r.thumb) : undefined)
  on(1)
  return out
}

// ---- the demo's files: drawn here, never fetched ----
const SKIES = [["#F3C98B", "#E58F6B", "#39567A"], ["#BFD9E8", "#7FA9C9", "#2E4E5F"], ["#D8E3C8", "#8FB58A", "#3F5E4A"], ["#E9D3E0", "#B48CB0", "#4A3F66"], ["#F1D9B5", "#D9A27C", "#5A4A5E"]]
function sky(k: number, w: number, h: number): HTMLCanvasElement {
  const [a, b, c] = SKIES[k % SKIES.length], cv = canvas(w, h), g = cv.getContext("2d")!
  const grad = g.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, a); grad.addColorStop(0.62, b); grad.addColorStop(1, b)
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
  g.fillStyle = "rgba(255,255,255,0.75)"
  g.beginPath(); g.arc(w * (0.7 - (k % 4) * 0.14), h * 0.3, Math.min(w, h) * 0.09, 0, Math.PI * 2); g.fill()
  const hill = (y0: number, y1: number, y2: number, y3: number, alpha: number) => {
    g.globalAlpha = alpha
    g.fillStyle = c
    g.beginPath(); g.moveTo(0, h * y0); g.quadraticCurveTo(w * 0.2, h * y1, w * 0.42, h * y2); g.quadraticCurveTo(w * 0.7, h * (y2 + 0.1), w, h * y3); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill()
    g.globalAlpha = 1
  }
  hill(0.72, 0.5 + (k % 4) * 0.04, 0.66, 0.58, 0.85)
  hill(0.84, 0.7, 0.82, 0.78, 1)
  return cv
}
/** a demo chart (a picture named chart-…): a line or bars on a light or dark page, a grey title bar */
function chartPic(k: number, w: number, h: number): HTMLCanvasElement {
  const cv = canvas(w, h), g = cv.getContext("2d")!, dark = k % 2 === 1
  const ink = ["#2F6BE0", "#1FB386", "#E07A4F", "#8B5CF6", "#E0B13A"][k % 5]
  g.fillStyle = dark ? "#11151C" : "#FAFAF7"
  g.fillRect(0, 0, w, h)
  const u = Math.min(w, h) / 100
  g.fillStyle = "#8E8E8E"
  g.fillRect(w * 0.06, h * 0.07, w * 0.3, 3 * u)
  g.strokeStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)"
  g.lineWidth = u * 0.6
  for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(w * 0.06, h * (0.15 + i * 0.17)); g.lineTo(w * 0.94, h * (0.15 + i * 0.17)); g.stroke() }
  let seed = k * 97 + 13
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  if (k % 3 === 1) {
    const n = 14, bw = (w * 0.88) / n
    for (let i = 0; i < n; i++) { const v = 0.2 + r() * 0.7; g.fillStyle = ink; g.globalAlpha = 0.55 + r() * 0.45; g.fillRect(w * 0.06 + i * bw + bw * 0.18, h * (0.9 - v * 0.7), bw * 0.64, h * v * 0.7) }
    g.globalAlpha = 1
  } else {
    for (const [col, dash] of [[dark ? "#888" : "#999", true], [ink, false]] as const) {
      g.strokeStyle = col; g.lineWidth = u * (dash ? 0.8 : 1.4); g.setLineDash(dash ? [u * 2, u * 2] : [])
      g.beginPath()
      let y = 0.6
      for (let i = 0; i <= 30; i++) { y = Math.max(0.25, Math.min(0.85, y + (r() - 0.5) * 0.12)); const x = w * (0.06 + (i / 30) * 0.88); i ? g.lineTo(x, h * y) : g.moveTo(x, h * y) }
      g.stroke()
    }
    g.setLineDash([])
  }
  return cv
}
/** a small PDF of `pages` pages, each with a line of words and its number (the demo's bill: something to scroll) */
function pdf(words: string, pages = 3): Blob {
  const parts: string[] = ["%PDF-1.4\n"], at: number[] = []
  const obj = (s: string) => { at.push(parts.join("").length); parts.push(`${at.length} 0 obj\n${s}\nendobj\n`) }
  const clean = words.replace(/[()\\]/g, "")
  // 1 catalog, 2 pages, 3 font, then a page and its words for each page
  const kids = Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(" ")
  obj("<< /Type /Catalog /Pages 2 0 R >>")
  obj(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`)
  obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
  for (let i = 0; i < pages; i++) {
    const text = `BT /F1 20 Tf 72 720 Td (${clean}) Tj ET BT /F1 12 Tf 72 690 Td (Page ${i + 1} of ${pages}) Tj ET 0.85 g 72 600 451 60 re f`
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`)
    obj(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`)
  }
  const xref = parts.join("").length
  parts.push(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: "application/pdf" })
}
/** the sample notes' files (lib/demo.ts) get their bytes: drawn pictures and a small PDF, in this page's memory only */
export async function seedDemoFiles(files: NoteFile[]): Promise<void> {
  let k = 0
  for (const f of files) {
    try {
      if (isPicture(f)) {
        const n = k++, draw = f.name.startsWith("chart-") ? chartPic : sky, big = draw(n, f.w ?? 1600, f.h ?? 1200), small = draw(n, 400, 400)
        const [a, b] = await Promise.all([jpeg(big, 0.85), jpeg(small, 0.8)])
        keepLocal(f.id, URL.createObjectURL(a), URL.createObjectURL(b))
      } else keepLocal(f.id, URL.createObjectURL(f.type === "application/pdf" ? pdf(f.name) : new Blob([f.name], { type: f.type })))
    } catch { /* it shows as a file that is not here */ }
  }
}
