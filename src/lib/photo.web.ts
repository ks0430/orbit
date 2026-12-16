/** the background photo: downscaled and kept in this browser only (IndexedDB); it never syncs or leaves the device */
import { toHex } from "./colour"

export type SavedPhoto = { avg: string }
export const PHOTO_OK = typeof indexedDB !== "undefined"
const MAX = 1920

function store<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("orbit-look", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("files")
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const t = db.transaction("files", mode)
      const r = f(t.objectStore("files"))
      t.oncomplete = () => { db.close(); resolve(r.result) }
      t.onerror = t.onabort = () => { db.close(); reject(t.error) }
    }
  })
}

async function decode(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally { URL.revokeObjectURL(url) }
}

export async function savePhoto(file: Blob): Promise<SavedPhoto> {
  const img = await decode(file)
  const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement("canvas")
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
  const g = c.getContext("2d")!
  g.fillStyle = "#fff" // a transparent PNG gets a white ground
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, 0, 0, c.width, c.height)
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("photo"))), "image/jpeg", 0.85))
  // its average colour decides light or dark text
  const s = document.createElement("canvas")
  s.width = s.height = 24
  const sg = s.getContext("2d", { willReadFrequently: true })!
  sg.drawImage(c, 0, 0, 24, 24)
  const d = sg.getImageData(0, 0, 24, 24).data
  const sum = [0, 0, 0]
  for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) sum[j] += d[i + j]
  await store("readwrite", (x) => x.put(blob, "photo"))
  return { avg: toHex(sum.map((v) => v / (24 * 24))) }
}

/** an object URL for the saved photo, or null */
export async function loadPhoto(): Promise<string | null> {
  try {
    const b = await store<Blob | undefined>("readonly", (x) => x.get("photo"))
    return b ? URL.createObjectURL(b) : null
  } catch { return null }
}

export const removePhoto = async (): Promise<void> => { await store("readwrite", (x) => x.delete("photo")).catch(() => {}) }
