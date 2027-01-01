/**
 * The apps: choosing photos and files (expo-image-picker, expo-document-picker), making pictures smaller on the device
 * (expo-image-manipulator) and sending them to the account's file store (expo-file-system), as the web does
 * (fileIO.web.ts has the rules: no more than PICTURE_MAX px on the long side as a JPEG, a small square for the list, GIFs
 * and SVGs as they are). Those are native parts: an app built before they were added has none of them, and then nothing
 * can be added here (CAN_ATTACH false; the files added elsewhere still show).
 * Without an account (notes on this device only) nothing is sent: the file stays on the device, where it was picked.
 */
import { Platform } from "react-native"
import { cleanType, drawsHeic, FILE_MAX_BYTES, fileId, fit, isPicture, jpegName, keepsAsIs, PICTURE_MAX, safeName, setDrawsHeic, SHOT_MAX, THUMB_MAX_BYTES, thumbCrop, typeOf, uploadAs } from "./files"
import { config } from "./config"
import { filesSession, hasFileStore, keepLocal } from "./fileLinks"
import type { NoteFile } from "./notes"

type IP = typeof import("expo-image-picker")
type DP = typeof import("expo-document-picker")
type IM = typeof import("expo-image-manipulator")
type FS = typeof import("expo-file-system")
const need = <T,>(f: () => T): T | null => { try { return f() } catch { return null } }
const ip = need(() => require("expo-image-picker") as IP)
const dp = need(() => require("expo-document-picker") as DP)
const im = need(() => require("expo-image-manipulator") as IM)
const fs = need(() => require("expo-file-system") as FS)

export const CAN_ATTACH = Platform.OS !== "web" && !!(ip && dp && im && fs)
// the iPhone app draws HEIC: such a file on a note shows as a picture there
setDrawsHeic(drawsHeic(Platform.OS))
/** a picked file: where it is on the device, and what it is */
export type Chosen = { uri: string; name: string; size: number; type: string }
export type PickKind = "photos" | "camera" | "file"
export type FileFault = "offline" | "auth" | "tooBig" | "setup" | "failed"
export class FileError extends Error {
  constructor(public fault: FileFault) { super(fault) }
}

const sizeOf = (uri: string, given?: number | null): number => {
  if (given && given > 0) return given
  try { return new fs!.File(uri).size || 0 } catch { return 0 }
}

// ---- choosing ----
export const readyPickers = () => {}
/** open the device's chooser; what is chosen goes to `to` */
export function pick(kind: PickKind, to: (files: Chosen[]) => void) {
  if (!CAN_ATTACH) return
  ;(async () => {
    if (kind === "file") {
      const r = await dp!.getDocumentAsync({ multiple: true, copyToCacheDirectory: true })
      if (r.canceled) return
      return to(r.assets.map((a) => ({ uri: a.uri, name: a.name || "file", size: sizeOf(a.uri, a.size), type: a.mimeType || "" })))
    }
    if (kind === "camera" && !(await ip!.requestCameraPermissionsAsync()).granted) return
    const r = kind === "camera"
      ? await ip!.launchCameraAsync({ mediaTypes: ["images"], quality: 1 })
      : await ip!.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 10, quality: 1 })
    if (r.canceled) return
    const t = Date.now()
    to(r.assets.map((a, i) => ({ uri: a.uri, name: a.fileName || `photo-${t + i}.jpg`, size: sizeOf(a.uri, a.fileSize), type: a.mimeType || "image/jpeg" })))
  })().catch(() => {})
}

// ---- pictures ----
const typed = (f: Chosen) => typeOf(f.name, f.type)
export const shrinks = (f: Chosen): boolean => uploadAs({ name: f.name, type: typed(f) }) !== "file" && !keepsAsIs(typed(f))
export const previewOf = (f: Chosen): string | undefined => (isPicture({ type: typed(f) }) ? f.uri : undefined)
export const dropPreview = (_url?: string) => {}

type Ready = { uri: string; size: number; name: string; type: string; w?: number; h?: number; thumb?: { uri: string; size: number } }
const SMALL = 1024 * 1024

async function jpeg(uri: Parameters<IM["ImageManipulator"]["manipulate"]>[0], change: (c: ReturnType<IM["ImageManipulator"]["manipulate"]>) => void, q: number) {
  const c = im!.ImageManipulator.manipulate(uri)
  change(c)
  const out = await (await c.renderAsync()).saveAsync({ compress: q, format: im!.SaveFormat.JPEG })
  return { uri: out.uri, w: out.width, h: out.height, size: sizeOf(out.uri) }
}

/** what goes up for a chosen file */
async function prepare(f: Chosen): Promise<Ready> {
  const type = typed(f), name = safeName(f.name)
  const asIs: Ready = { uri: f.uri, size: f.size, name, type }
  const as = uploadAs({ name, type }), heic = as === "jpeg"
  if (as === "file" || keepsAsIs(type)) return asIs
  let nw = 0, nh = 0
  // a HEIC photo this device cannot read stays a file, as it is
  try { const ref = await im!.ImageManipulator.manipulate(f.uri).renderAsync(); nw = ref.width; nh = ref.height } catch { return heic ? asIs : { ...asIs, type: "application/octet-stream" } }
  if (!nw || !nh) return asIs
  let thumb: Ready["thumb"]
  try {
    const t = thumbCrop(nw, nh)
    const small = await jpeg(f.uri, (c) => { c.crop({ originX: t.sx, originY: t.sy, width: t.side, height: t.side }).resize({ width: t.out, height: t.out }) }, 0.8)
    thumb = small.size > 0 && small.size <= THUMB_MAX_BYTES ? { uri: small.uri, size: small.size } : undefined
  } catch { thumb = undefined }
  const size = fit(nw, nh, PICTURE_MAX)
  const own: Ready = heic ? asIs : { ...asIs, w: nw, h: nh, thumb } // a HEIC photo is never kept as it is: not every device draws it
  if (!heic && (type === "image/png" || (size.k === 1 && f.size <= SMALL))) return own // a PNG may have see-through parts: it stays a PNG
  try {
    const out = await jpeg(f.uri, (c) => { if (size.k !== 1) c.resize({ width: size.w, height: size.h }) }, 0.85)
    if (!out.size || (!heic && size.k === 1 && out.size >= f.size)) return own
    return { uri: out.uri, size: out.size, name: safeName(jpegName(name)), type: "image/jpeg", w: out.w, h: out.h, thumb }
  } catch { return own }
}

// ---- a part of a photo (ui/chats/PhotoCrop) ----
/** a photo to choose a part of: the right way up, one still picture. See-through parts get the ground the system gives
 *  a JPEG, and the crop view shows it */
export type Shot = { uri: string; w: number; h: number; name: string }

/** open a chosen file, or the address of one that is kept (brought here first); throws if it cannot be read here */
export async function openPhoto(src: Chosen | string, name: string): Promise<Shot> {
  let uri = typeof src === "string" ? src : src.uri
  if (/^https?:/.test(uri)) uri = (await fs!.File.downloadFileAsync(uri, new fs!.File(fs!.Paths.cache, `photo-${fileId()}.jpg`))).uri
  const ref = await im!.ImageManipulator.manipulate(uri).renderAsync()
  const size = fit(ref.width, ref.height, SHOT_MAX)
  const { uri: out, w, h } = await jpeg(ref, (c) => { if (size.k !== 1) c.resize({ width: size.w, height: size.h }) }, 0.92)
  return { uri: out, w, h, name }
}
export const dropPhoto = (_s: Shot) => {}

/** the square `r` of it (lib/crop: cropRect) as a JPEG of its own */
export async function cropPhoto(s: Shot, r: { x: number; y: number; side: number; out: number }): Promise<Chosen> {
  const out = await jpeg(s.uri, (c) => {
    c.crop({ originX: r.x, originY: r.y, width: r.side, height: r.side })
    if (r.out < r.side) c.resize({ width: r.out, height: r.out })
  }, 0.9)
  return { uri: out.uri, name: jpegName(safeName(s.name)), size: out.size, type: "image/jpeg" }
}

// ---- sending ----
async function put(url: string, uri: string, type: string, on: (p: number) => void, stop?: AbortSignal) {
  let r: { status: number }
  try {
    r = await new fs!.File(uri).upload(url, {
      httpMethod: "PUT", uploadType: fs!.UploadType.BINARY_CONTENT, headers: { "content-type": type }, signal: stop,
      onProgress: (p) => { if (p.totalBytes > 0) on(p.bytesSent / p.totalBytes) },
    })
  } catch (e: any) {
    if (stop?.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" })
    throw new FileError("failed")
  }
  if (r.status < 200 || r.status >= 300) throw new FileError("failed")
}

async function send(r: Ready, id: string, on: (p: number) => void, stop?: AbortSignal): Promise<NoteFile> {
  const token = await filesSession.token().catch(() => null)
  if (!token) throw new FileError("auth")
  let res: Response
  try {
    res = await fetch(`${config.api}/files/upload`, {
      method: "POST", signal: stop,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ files: [{ id, name: r.name, type: r.type, size: r.size, ...(r.thumb ? { thumb: true, thumbSize: r.thumb.size } : {}) }] }),
    })
  } catch (e: any) {
    if (e?.name === "AbortError") throw e
    throw new FileError("offline")
  }
  if (!res.ok) throw new FileError(res.status === 401 ? "auth" : res.status === 413 ? "tooBig" : res.status === 503 ? "setup" : "failed")
  const got: { id: string; name: string; type: string; size: number; url: string; thumbUrl?: string } = (await res.json()).files[0]
  await put(got.url, r.uri, got.type, (p) => on(0.05 + p * (r.thumb ? 0.85 : 0.95)), stop)
  let thumb = false
  if (r.thumb && got.thumbUrl) {
    await put(got.thumbUrl, r.thumb.uri, "image/jpeg", (p) => on(0.9 + p * 0.1), stop)
    thumb = true
  }
  return { id, name: got.name, type: got.type, size: got.size, ...(r.w && r.h ? { w: r.w, h: r.h } : {}), ...(thumb ? { thumb } : {}) }
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/** a chosen file becomes a note's file: made smaller if it is a picture, sent to the account's store (once more if that
 *  fails), and shown from the device at once. `on` = how far it is, 0 to 1. Throws a FileError */
export async function attach(f: Chosen, id: string, on: (p: number) => void, stop?: AbortSignal): Promise<NoteFile> {
  if (!CAN_ATTACH) throw new FileError("failed")
  on(0.02)
  const r = await prepare(f)
  if (r.size > FILE_MAX_BYTES || r.size === 0) throw new FileError("tooBig")
  let out: NoteFile
  if (hasFileStore()) {
    try { out = await send(r, id, on, stop) } catch (e: any) {
      if (e?.name === "AbortError" || (e instanceof FileError && e.fault !== "failed")) throw e
      await wait(900)
      if (stop?.aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" })
      out = await send(r, id, on, stop)
    }
  } else out = { id, name: r.name, type: cleanType(r.type), size: r.size, ...(r.w && r.h ? { w: r.w, h: r.h } : {}), ...(r.thumb ? { thumb: true } : {}) }
  keepLocal(id, r.uri, r.thumb?.uri)
  on(1)
  return out
}

export const seedDemoFiles = async (_files: NoteFile[]): Promise<void> => {}
