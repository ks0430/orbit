/**
 * The app state: who is signed in, the notes and tag states of this account, and background sync.
 * Notes save to the local store first (instant, offline) and are marked dirty; sync sends dirty rows to
 * the API and takes newer rows back (last write wins on `updated`). Deletes are soft.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppState, Platform } from "react-native"
import { config } from "./config"
import { db } from "./db"
import type { Row } from "./db.types"
import { demoNotes } from "./demo"
import { markDeleted, newId, renameTag, withStatus, type Note, type Status, type TagState } from "./notes"
import { prefs } from "./prefs"
import { secure } from "./secure"
import { refresh as refreshTokens, type Tokens } from "./tokens"

export type Mode = "loading" | "signed-out" | "local" | "account" | "demo"
type SyncState = "idle" | "syncing" | "offline" | "error"

type Ctx = {
  mode: Mode
  email: string
  notes: Note[]
  tags: Record<string, TagState>
  sync: SyncState
  lastAdded: string | null
  add(body: string): Note
  edit(id: string, body: string): void
  remove(id: string): () => void
  /** one batched soft delete; the undo restores them all */
  removeMany(ids: string[]): () => void
  restore(n: Note): void
  /** none / to do / doing / done; bumps `updated` so it syncs */
  setStatus(id: string, status: Status | undefined): void
  /** a tag's colour (undefined = back to the automatic one) */
  setTagColor(tag: string, color: string | undefined): void
  setTagState(tag: string, state: TagState["state"]): () => void
  mergeTag(from: string, to: string): () => void
  signedIn(t: Tokens): Promise<void>
  useLocal(): Promise<void>
  /** false if some notes have not reached the server yet (nothing is cleared then) */
  signOut(force?: boolean): Promise<boolean>
  syncNow(): Promise<void>
}

const C = createContext<Ctx | null>(null)
export const useStore = () => useContext(C)!

const TOKENS = "orbit.tokens"
const isDemo = () => Platform.OS === "web" && typeof location !== "undefined" && /[?&]demo=1/.test(location.search)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("loading")
  const [tokens, setTokens] = useState<Tokens | null>(null)
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [sync, setSync] = useState<SyncState>("idle")
  const [lastAdded, setLastAdded] = useState<string | null>(null)
  const ns = useRef("local")
  const meta = useRef<Record<string, string>>({})
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const tokRef = useRef(tokens)
  tokRef.current = tokens

  const loadNs = useCallback(async (name: string) => {
    ns.current = name
    const d = await db.load(name)
    meta.current = d.meta
    setRows(Object.fromEntries(d.rows.map((r) => [`${r.kind}:${r.id}`, r])))
  }, [])

  // start: demo (web ?demo=1), a saved account, local-only, or the sign-in screen
  useEffect(() => {
    ;(async () => {
      if (isDemo()) {
        await db.clear("demo")
        await db.put("demo", demoNotes().map((n) => ({ kind: "note", id: n.id, data: n, dirty: false })))
        await loadNs("demo")
        return setMode("demo")
      }
      const saved = await secure.get(TOKENS)
      if (saved) {
        const t: Tokens = JSON.parse(saved)
        setTokens(t)
        await loadNs(`u:${t.sub}`)
        return setMode("account")
      }
      if ((await prefs.get("mode")) === "local") {
        await loadNs("local")
        return setMode("local")
      }
      setMode("signed-out")
    })()
  }, [loadNs])

  const write = useCallback((changed: Row[]) => {
    setRows((prev) => {
      const next = { ...prev }
      for (const r of changed) next[`${r.kind}:${r.id}`] = r
      return next
    })
    db.put(ns.current, changed)
    scheduleSync()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- sync ----
  const access = useCallback(async () => {
    let t = tokRef.current
    if (!t) return null
    if (t.exp - Date.now() < 60_000) {
      try {
        t = await refreshTokens(t)
      } catch (e: any) {
        if (e.code === "NotAuthorizedException") {
          setMode("signed-out")
          return null
        }
        throw e
      }
      setTokens(t)
      tokRef.current = t
      await secure.set(TOKENS, JSON.stringify(t))
    }
    return t.access
  }, [])

  const running = useRef(false)
  const syncNow = useCallback(async () => {
    if (running.current || !tokRef.current) return
    running.current = true
    setSync("syncing")
    try {
      const token = await access()
      if (!token) return
      for (let round = 0; round < 20; round++) {
        const dirty = Object.values(rowsRef.current).filter((r) => r.dirty).slice(0, 400)
        const since = Number(meta.current.since || 0)
        const r = await fetch(`${config.api}/sync`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ since, changes: dirty.map((d) => ({ kind: d.kind, id: d.id, ...d.data })) }),
        })
        if (r.status === 401) throw new Error("auth")
        if (!r.ok) throw new Error(`sync ${r.status}`)
        const res: { now: number; changes: any[] } = await r.json()
        const cur = rowsRef.current
        const changed: Row[] = []
        // what we sent is clean now, unless it changed again meanwhile
        for (const d of dirty) {
          const c = cur[`${d.kind}:${d.id}`]
          if (c && c.data.updated === d.data.updated) changed.push({ ...c, dirty: false } as Row)
        }
        for (const s of res.changes) {
          const k = `${s.kind}:${s.id}`
          const local = cur[k]
          if (local && local.data.updated >= s.updated) continue
          const { kind, id, ...data } = s
          if (kind === "note") changed.push({ kind, id, data: { id, ...data }, dirty: false })
          else if (kind === "tag") changed.push({ kind, id, data: { name: id, ...data }, dirty: false })
        }
        if (changed.length) {
          setRows((prev) => {
            const next = { ...prev }
            for (const c of changed) next[`${c.kind}:${c.id}`] = c
            rowsRef.current = next
            return next
          })
          await db.put(ns.current, changed)
        }
        // a 5-minute overlap catches rows another device wrote while we were reading
        meta.current.since = String(res.now - 5 * 60_000)
        await db.setMeta(ns.current, "since", meta.current.since)
        if (dirty.length < 400) break
      }
      setSync("idle")
    } catch (e: any) {
      setSync(e?.message === "auth" ? "error" : "offline")
    } finally {
      running.current = false
    }
  }, [access])

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scheduleSync = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => syncNow(), 1200)
  }

  useEffect(() => {
    if (mode !== "account") return
    syncNow()
    const iv = setInterval(syncNow, 30_000)
    const sub = AppState.addEventListener("change", (s) => s === "active" && syncNow())
    const onFocus = () => syncNow()
    if (Platform.OS === "web") window.addEventListener("focus", onFocus)
    return () => {
      clearInterval(iv)
      sub.remove()
      if (Platform.OS === "web") window.removeEventListener("focus", onFocus)
    }
  }, [mode, syncNow])

  // ---- notes ----
  const notes = useMemo(() => Object.values(rows).filter((r) => r.kind === "note").map((r) => r.data as Note), [rows])
  const tags = useMemo(() => {
    const out: Record<string, TagState> = {}
    for (const r of Object.values(rows)) if (r.kind === "tag" && !r.data.deleted) out[r.id] = r.data as TagState
    return out
  }, [rows])

  const noteRow = (n: Note): Row => ({ kind: "note", id: n.id, data: n, dirty: true })
  const get = (id: string) => rowsRef.current[`note:${id}`]?.data as Note | undefined

  const add = useCallback((body: string) => {
    const t = Date.now()
    const n: Note = { id: newId(), body, created: t, updated: t }
    setLastAdded(n.id)
    setTimeout(() => setLastAdded((x) => (x === n.id ? null : x)), 1800) // only the slide-in + glow
    write([noteRow(n)])
    return n
  }, [write])

  const edit = useCallback((id: string, body: string) => {
    const n = get(id)
    if (n && n.body !== body) write([noteRow({ ...n, body, updated: Date.now() })])
  }, [write])

  const remove = useCallback((id: string) => {
    const n = get(id)
    if (!n) return () => {}
    write([noteRow({ ...n, deleted: true, updated: Date.now() })])
    return () => write([noteRow({ ...n, deleted: false, updated: Date.now() })])
  }, [write])

  const removeMany = useCallback((ids: string[]) => {
    const before = ids.map(get).filter((n): n is Note => !!n && !n.deleted)
    if (!before.length) return () => {}
    write(markDeleted(before, true, Date.now()).map(noteRow))
    return () => write(markDeleted(before, false, Date.now()).map(noteRow))
  }, [write])

  const restore = useCallback((n: Note) => write([noteRow({ ...n, updated: Date.now() })]), [write])

  const setStatus = useCallback((id: string, status: Status | undefined) => {
    const n = get(id)
    if (n && n.status !== status) write([noteRow(withStatus(n, status, Date.now()))])
  }, [write])

  // tag rows keep every field (state, colour, merged_into); each setter changes only its own
  const tagRow = (k: string, patch: Partial<TagState>): Row => {
    const cur = rowsRef.current[`tag:${k}`]?.data as TagState | undefined
    const data: TagState = { ...(cur && !cur.deleted ? cur : {}), name: k, ...patch, updated: Date.now() }
    for (const f of ["state", "color", "merged_into"] as const) if (data[f] === undefined) delete data[f]
    delete data.deleted
    return { kind: "tag", id: k, data, dirty: true }
  }

  const setTagState = useCallback((tag: string, state: TagState["state"]) => {
    const k = tag.toLowerCase()
    const before = rowsRef.current[`tag:${k}`]?.data as TagState | undefined
    write([tagRow(k, { state })])
    return () => write([tagRow(k, { state: before?.state })])
  }, [write]) // eslint-disable-line react-hooks/exhaustive-deps

  const setTagColor = useCallback((tag: string, color: string | undefined) => {
    write([tagRow(tag.toLowerCase(), { color })])
  }, [write]) // eslint-disable-line react-hooks/exhaustive-deps

  const mergeTag = useCallback((from: string, to: string) => {
    const t = Date.now()
    const before: Note[] = []
    const changed: Row[] = []
    for (const r of Object.values(rowsRef.current)) {
      if (r.kind !== "note" || r.data.deleted) continue
      const body = renameTag(r.data.body, from, to)
      if (body !== r.data.body) {
        before.push(r.data)
        changed.push(noteRow({ ...r.data, body, updated: t }))
      }
    }
    write(changed)
    return () => write(before.map((n) => noteRow({ ...n, updated: Date.now() })))
  }, [write])

  // ---- account ----
  const signedIn = useCallback(async (t: Tokens) => {
    await secure.set(TOKENS, JSON.stringify(t))
    const was = ns.current
    // notes written before signing in (this device only) move into the account
    if (was === "local") {
      const local = await db.load("local")
      if (local.rows.length) {
        await db.put(`u:${t.sub}`, local.rows.map((r) => ({ ...r, dirty: true })))
        await db.clear("local")
      }
    }
    await prefs.set("mode", "account")
    setTokens(t)
    tokRef.current = t
    await loadNs(`u:${t.sub}`)
    setMode("account")
  }, [loadNs])

  const useLocal = useCallback(async () => {
    await prefs.set("mode", "local")
    await loadNs("local")
    setMode("local")
  }, [loadNs])

  const signOut = useCallback(async (force = false) => {
    const t = tokRef.current
    if (t && !force) {
      await syncNow()
      if (Object.values(rowsRef.current).some((r) => r.dirty)) return false
    }
    if (t) await db.clear(`u:${t.sub}`) // the server has everything that was synced
    await secure.set(TOKENS, null)
    await prefs.set("mode", null)
    setTokens(null)
    setRows({})
    setMode("signed-out")
    return true
  }, [syncNow])

  const value: Ctx = {
    mode, email: tokens?.email ?? "", notes, tags, sync, lastAdded,
    add, edit, remove, removeMany, restore, setStatus, setTagColor, setTagState, mergeTag, signedIn, useLocal, signOut, syncNow,
  }
  return <C.Provider value={value}>{children}</C.Provider>
}
