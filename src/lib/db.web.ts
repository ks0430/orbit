/** web: the same rows in localStorage (expo-sqlite on web needs cross-origin isolation headers; not worth it for a few thousand notes) */
import type { DB, Row } from "./db.types"

type Blob = { rows: Record<string, Row>; meta: Record<string, string> }
const key = (ns: string) => `orbit.v1.${ns}`
const read = (ns: string): Blob => {
  try {
    const s = localStorage.getItem(key(ns))
    if (s) return JSON.parse(s)
  } catch {}
  return { rows: {}, meta: {} }
}
const write = (ns: string, b: Blob) => localStorage.setItem(key(ns), JSON.stringify(b))

export const db: DB = {
  async load(ns) {
    const b = read(ns)
    return { rows: Object.values(b.rows), meta: b.meta }
  },
  async put(ns, rows) {
    const b = read(ns)
    for (const r of rows) b.rows[`${r.kind}:${r.id}`] = r
    write(ns, b)
  },
  async setMeta(ns, k, v) {
    const b = read(ns)
    b.meta[k] = v
    write(ns, b)
  },
  async clear(ns) {
    localStorage.removeItem(key(ns))
  },
}
