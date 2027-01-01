/**
 * Where a note's files are read from. Nothing in the file store is public: the API gives a signed address for each
 * file, good for an hour, and only for the caller's own files. Here they are asked for in batches (one call for a
 * day's pictures), kept while they are good and asked for again before they run out.
 * Files that have no place on a server (the demo, notes kept on this device only) and files just sent from here are
 * read from the device's own memory instead (`keepLocal`): those are gone when the page is closed.
 */
import { useEffect, useState } from "react"
import { config } from "./config"
import type { NoteFile } from "./notes"

/** the file itself · its small square · the file as a download */
export type Variant = "full" | "thumb" | "download"
/** who is asking (set by lib/store): only an account has a file store */
export const filesSession: { mode: string; token: () => Promise<string | null> } = { mode: "loading", token: async () => null }
export const hasFileStore = () => filesSession.mode === "account"

/** asked for again this long before it runs out */
const MARGIN = 10 * 60_000
/** as many as the API takes in one call */
const BATCH = 60

type Entry = { url: string; until: number }
const local = new Map<string, { full: string; thumb?: string }>()
const cache = new Map<string, Entry>()
const key = (id: string, v: Variant) => `${id}:${v}`

// ---- this device's own copies ----
const watchers = new Set<() => void>()
/** a file whose bytes are here: object URLs (web) for it and its small square */
export function keepLocal(id: string, full: string, thumb?: string) {
  local.set(id, { full, thumb })
  watchers.forEach((f) => f())
}
export const hasLocal = (id: string) => local.has(id)

/** the address of a file if it is known right now */
export function linkNow(f: Pick<NoteFile, "id">, v: Variant, now = Date.now(), stored = false): string | undefined {
  const mine = stored ? undefined : local.get(f.id)
  if (mine) return v === "thumb" ? mine.thumb ?? mine.full : mine.full
  const e = cache.get(key(f.id, v))
  return e && e.until - MARGIN > now ? e.url : undefined
}

// ---- asking the API, a batch at a time ----
type Ask = { f: Pick<NoteFile, "id" | "name">; v: Variant; done: ((url: string | null) => void)[] }
let queue = new Map<string, Ask>()
/** asked for, not answered yet: who asks for the same meanwhile waits for that answer */
const going = new Map<string, Ask>()
let timer: ReturnType<typeof setTimeout> | null = null

async function flush() {
  timer = null
  const asks = [...queue.values()]
  queue = new Map()
  for (const a of asks) going.set(key(a.f.id, a.v), a)
  for (let i = 0; i < asks.length; i += BATCH) {
    const part = asks.slice(i, i + BATCH)
    let links: { url: string | null }[] = []
    try {
      const token = await filesSession.token()
      if (!token) throw new Error("auth")
      const r = await fetch(`${config.api}/files/links`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ files: part.map((a) => ({ id: a.f.id, name: a.f.name, ...(a.v === "thumb" ? { thumb: true } : a.v === "download" ? { download: true } : {}) })) }),
      })
      if (!r.ok) throw new Error(`links ${r.status}`)
      const res: { links: { url: string | null }[]; expires: number } = await r.json()
      links = res.links ?? []
      const until = Date.now() + (res.expires || 3600) * 1000
      part.forEach((a, n) => { const url = links[n]?.url; if (url) cache.set(key(a.f.id, a.v), { url, until }) })
    } catch { links = [] }
    part.forEach((a, n) => { going.delete(key(a.f.id, a.v)); a.done.forEach((d) => d(links[n]?.url ?? null)) })
  }
}

/** the address of a file: at once if it is known, else from the API (null = it could not be had); `stored` = the file
 *  store's own, never this device's copy (the apps cannot hand their file:// copy to a browser or another app) */
export function link(f: Pick<NoteFile, "id" | "name">, v: Variant, stored = false): Promise<string | null> {
  const now = linkNow(f, v, Date.now(), stored)
  if (now) return Promise.resolve(now)
  if (!hasFileStore()) return Promise.resolve(null)
  return new Promise((done) => {
    const k = key(f.id, v), a = queue.get(k) ?? going.get(k)
    if (a) a.done.push(done)
    else queue.set(k, { f, v, done: [done] })
    timer ??= setTimeout(flush, 30)
  })
}

/** forget an address that did not work (it ran out, or the file was replaced) */
export const forgetLink = (id: string, v: Variant) => { cache.delete(key(id, v)) }

export type Linked = { url?: string; /** it could not be had: "gone" = it was only ever on a device and is no longer here */ failed?: "gone" | "error"; retry: () => void }

/** a file's address for as long as something shows it: asked for when needed (not while `off`), again shortly before it
 *  runs out when `fresh` (a link to tap; a picture that has loaded needs no new one), and once more after a failure */
export function useFileLink(f: Pick<NoteFile, "id" | "name"> | null | undefined, v: Variant, opts: { off?: boolean; fresh?: boolean } = {}): Linked {
  const id = f?.id, name = f?.name
  const [turn, setTurn] = useState(0)
  const [got, setGot] = useState<{ k: string; url?: string; failed?: "gone" | "error" }>({ k: "" })
  const k = id ? `${key(id, v)}:${turn}` : ""
  useEffect(() => {
    if (!id || name == null || opts.off) return
    let gone = false, again: ReturnType<typeof setTimeout> | null = null
    const file = { id, name }
    const ask = (tries: number) => {
      link(file, v).then((url) => {
        if (gone) return
        if (url) {
          setGot({ k, url })
          const e = cache.get(key(id, v))
          if (opts.fresh && e && !hasLocal(id)) again = setTimeout(() => ask(0), Math.max(60_000, e.until - MARGIN - Date.now() + 1000))
        } else if (!hasFileStore()) setGot({ k, failed: "gone" })
        else if (tries < 1) again = setTimeout(() => ask(tries + 1), 4000)
        else setGot({ k, failed: "error" })
      })
    }
    const have = linkNow(file, v)
    if (have) setGot({ k, url: have })
    ask(0)
    // bytes that arrive on this device later (the demo's pictures are drawn after the page is up)
    const seen = () => { const u = linkNow(file, v); if (u && !gone) setGot({ k, url: u }) }
    watchers.add(seen)
    return () => { gone = true; watchers.delete(seen); if (again) clearTimeout(again) }
  }, [k, name, opts.off, opts.fresh]) // eslint-disable-line react-hooks/exhaustive-deps
  const url = got.k === k ? got.url : id ? linkNow({ id }, v) : undefined
  return { url, failed: got.k === k && !url ? got.failed : undefined, retry: () => { if (id) forgetLink(id, v); setTurn((n) => n + 1) } }
}
