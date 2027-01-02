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
import { useChatsLook } from "./chatsPref"
import { demoChats, demoDays, demoMarks, demoNotes, demoViews } from "./demo"
import { cleanMark, crossedOn, fromServer, toggledDay, type DayMark, type DayState } from "./marks"
import { seedDemoFiles } from "./fileIO"
import { forgetEmailAlerts } from "./alertSettings"
import { filesSession } from "./fileLinks"
import { cleanFiles, sameFiles } from "./files"
import { EMPTY, move, record, what, type Change, type What } from "./history"
import { dayKey, markDeleted, moveToDay, newId, renameTag, withStatus, type Note, type NoteFile, type Status, type TagState } from "./notes"
import { toTomorrow as tomorrowOf } from "./alerts"
import { onDay, statusRows, withoutPlan, withPlan, withStar, type Plan } from "./plan"
import { prefs } from "./prefs"
import { secure } from "./secure"
import { liveViews, mergeView, type View } from "./views"
import { bookFromServer, mergeTick, questFromServer, sameTick, tickFromServer, withDone, withStep, type BookRow, type QuestRow, type Tick } from "./quests"
import { refresh as refreshTokens, type Tokens } from "./tokens"

export type Mode = "loading" | "signed-out" | "local" | "account" | "demo"
type SyncState = "idle" | "syncing" | "offline" | "error"

type Ctx = {
  mode: Mode
  email: string
  /** how the account was signed in to */
  via?: Tokens["via"]
  notes: Note[]
  tags: Record<string, TagState>
  /** the saved views, in their order (lib/views) */
  views: View[]
  /** the day marks (lib/marks), deleted ones left out */
  marks: DayMark[]
  /** the days crossed off (or back) by hand, by dayKey */
  days: Record<string, DayState>
  /** the days that passed are crossed off by themselves (a setting of this device, on unless turned off) */
  crossPast: boolean
  setCrossPast(on: boolean): void
  /** is this day (a dayKey) crossed off? */
  isCrossed(key: string): boolean
  /** a mark made or changed (one step of the undo history; it syncs). Returns its undo */
  putMark(m: DayMark): () => void
  removeMark(id: string): () => void
  /** a day crossed off, or back */
  toggleCrossed(key: string): () => void
  /** a view saved, changed or (deleted: true) taken away: not a step of the undo history; it syncs like a note */
  putViews(views: View[]): void
  /** the quest books' words as the server has them, and what was done in them (lib/quests: makeBook puts them together) */
  books: BookRow[]
  quests: QuestRow[]
  ticks: Tick[]
  /** a quest's step, or the quest itself (`step` null), done or not. Not a step of the undo history; it syncs */
  tickQuest(id: string, step: string | null, on: boolean): void
  /** the server's answer to a question of a page (an agent's keys, undoing what an agent did), asked as this account */
  ask(path: string, body?: object): Promise<{ status: number; data: any }>
  /** what an agent last changed in a book is taken back: "late" = it has changed the book again since */
  undoAgent(b: BookRow): Promise<"ok" | "late" | "failed">
  sync: SyncState
  lastAdded: string | null
  /** `files` = what is attached to it (lib/files.ts); `day` = a day to come: the note is written for that day (it stands
   *  at its start, without a clock time) */
  /** `extra.plan` = its date, time, repeat and alert, set with it (one step to undo) */
  add(body: string, files?: NoteFile[], day?: number, extra?: { status?: Status; star?: boolean; plan?: Plan }): Note
  /** new words, and (when given) the files it has from now on: [] takes them all off, undefined leaves them. `extra`: a
   *  status / Important picked while editing ("/done"), set in the same step; nothing given leaves the note's own */
  edit(id: string, body: string, files?: NoteFile[], extra?: { status?: Status; star?: boolean }): () => void
  remove(id: string): () => void
  /** one batched soft delete; the undo restores them all */
  removeMany(ids: string[]): () => void
  /** one step back / forward through every change made since the app was opened (undefined = nothing to undo / redo). It
   *  returns what it was, the notes it touched, and the way back */
  undo?: () => Undone | null
  redo?: () => Undone | null
  /** none / to do / doing / done; bumps `updated` so it syncs, and goes into the note's log. A repeating note set to
   *  Done makes its next one in the same step (lib/plan: statusRows): that one is returned, otherwise null */
  setStatus(id: string, status: Status | undefined): Note | null
  /** the note's day, clock time and repeat ("Date & repeat"); null takes them off */
  setPlan(id: string, plan: Plan | null): () => void
  /** important, or not */
  setStar(id: string, on: boolean): void
  /** the note leaves its (earlier) day and stands at the end of today; its log keeps where it was */
  moveToToday(id: string): () => void
  /** "Tomorrow" on a reminder: the note stands on the day after today, at the same clock time (lib/alerts) */
  toTomorrow(id: string): () => void
  /** a tag's colour (undefined = back to the automatic one) */
  setTagColor(tag: string, color: string | undefined): void
  setTagState(tag: string, state: TagState["state"]): () => void
  mergeTag(from: string, to: string): () => void
  signedIn(t: Tokens): Promise<void>
  useLocal(): Promise<void>
  /** false if some notes have not reached the server yet (nothing is cleared then) */
  signOut(force?: boolean): Promise<boolean>
  /** the account deleted for good on the server (POST /account/delete: notes, files, settings, the sign-in itself), then
   *  this device's copy of it cleared and signed out. False if the server did not confirm it (nothing is cleared then) */
  deleteAccount(): Promise<boolean>
  syncNow(): Promise<void>
}

/** the kinds of rows this app knows. Rows of a kind that is new to it (the app was updated) lie before `since`: then
 *  everything is asked for once more */
const KNOWN = "note tag view mark day book quest tick"

export type Undone = { what: What; notes: Note[] }

const C = createContext<Ctx | null>(null)
export const useStore = () => useContext(C)!

const TOKENS = "orbit.tokens"
const isDemo = () => Platform.OS === "web" && typeof location !== "undefined" && /[?&]demo=1/.test(location.search)

/** the same list as last time when nothing in it changed (a note written redraws no quest map) */
function useSame<T>(list: T[]): T[] {
  const was = useRef(list)
  if (was.current.length !== list.length || list.some((x, i) => x !== was.current[i])) was.current = list
  return was.current
}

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

  const history = useRef(EMPTY)
  const [can, setCan] = useState({ undo: false, redo: false })
  const setHistory = useCallback((h: typeof EMPTY) => {
    history.current = h
    const undo = h.past.length > 0, redo = h.future.length > 0
    setCan((c) => (c.undo === undo && c.redo === redo ? c : { undo, redo }))
  }, [])

  const loadNs = useCallback(async (name: string) => {
    ns.current = name
    setHistory(EMPTY)
    const d = await db.load(name)
    meta.current = d.meta
    setRows(Object.fromEntries(d.rows.map((r) => [`${r.kind}:${r.id}`, r])))
  }, [setHistory])

  // start: demo (web ?demo=1), a saved account, local-only, or the sign-in screen
  useEffect(() => {
    ;(async () => {
      if (isDemo()) {
        const sample = demoNotes()
        seedDemoFiles(sample.flatMap((n) => n.files ?? [])) // their bytes are drawn here, in this page's memory
        await db.clear("demo")
        await db.put("demo", sample.map((n) => ({ kind: "note", id: n.id, data: n, dirty: false })))
        await db.put("demo", demoViews().map((v) => ({ kind: "view", id: v.id, data: v, dirty: false })))
        await db.put("demo", [...demoMarks().map((m): Row => ({ kind: "mark", id: m.id, data: m, dirty: false })), ...demoDays().map((d): Row => ({ kind: "day", id: d.id, data: d, dirty: false }))])
        const { demoBook } = await import("./questDemo")
        const q = demoBook()
        await db.put("demo", [{ kind: "book", id: q.book.id, data: q.book, dirty: false }, ...q.quests.map((d): Row => ({ kind: "quest", id: d.id, data: d, dirty: false })), ...q.ticks.map((d): Row => ({ kind: "tick", id: d.id, data: d, dirty: false }))])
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

  const put = useCallback((changed: Row[]) => {
    const merge = (prev: Record<string, Row>) => {
      const next = { ...prev }
      for (const r of changed) next[`${r.kind}:${r.id}`] = r
      return next
    }
    rowsRef.current = merge(rowsRef.current) // two changes in a row: the second one must see the first
    setRows(merge)
    db.put(ns.current, changed)
    scheduleSync()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const back = useCallback((dir: "undo" | "redo", id?: number): Undone | null => {
    const m = move(history.current, dir, (kind, x) => rowsRef.current[`${kind}:${x}`]?.data, Date.now(), id)
    if (!m) {
      if (id == null) setHistory(dir === "undo" ? { ...history.current, past: [] } : { ...history.current, future: [] })
      return null
    }
    setHistory(m.history)
    put(m.rows.map((r) => ({ ...r, dirty: true }) as Row))
    return { what: what(m.step), notes: m.rows.filter((r) => r.kind === "note").map((r) => r.data as Note) }
  }, [put, setHistory])

  /** a change the user made: one step of the history. Returns its own undo */
  const steps = useRef(0)
  const write = useCallback((changed: Row[]) => {
    const id = ++steps.current
    const changes = changed.map((r): Change => ({ kind: r.kind, id: r.id, before: rowsRef.current[`${r.kind}:${r.id}`]?.data, after: r.data }))
    setHistory(record(history.current, { id, changes }))
    put(changed)
    return () => { back("undo", id) }
  }, [put, back, setHistory])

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
        const since = meta.current.kinds === KNOWN ? Number(meta.current.since || 0) : 0
        const r = await fetch(`${config.api}/sync`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify({ since, changes: dirty.map((d) => ({ kind: d.kind, id: d.id, ...d.data })) }),
        })
        if (r.status === 401) throw new Error("auth")
        if (!r.ok) throw new Error(`sync ${r.status}`)
        const res: { now: number; changes: any[]; kinds?: string[] } = await r.json()
        const cur = rowsRef.current
        const changed: Row[] = []
        // what we sent is clean now, unless it changed again meanwhile (or the server does not keep its kind yet)
        for (const d of dirty) {
          const c = cur[`${d.kind}:${d.id}`]
          if (!(res.kinds ?? ["note", "tag"]).includes(d.kind)) continue
          if (c && c.data.updated === d.data.updated) changed.push({ ...c, dirty: false } as Row)
        }
        for (const s of res.changes) {
          const k = `${s.kind}:${s.id}`
          const local = cur[k]
          if (s.kind === "tick") { // field by field: nothing ticked here or on another device is lost
            const got = tickFromServer(s.id, s), mine = local?.data as Tick | undefined
            if (!got) continue
            const both = mergeTick(mine, got)
            if (!mine || !sameTick(both, mine) || both.updated !== mine.updated) changed.push({ kind: "tick", id: s.id, data: both, dirty: !!local?.dirty && !sameTick(both, got) })
            continue
          }
          if (local && (local.data.updated > s.updated || (local.data.updated === s.updated && s.kind !== "view"))) continue // a view of the same age: mergeView
          const { kind, id, ...data } = s
          if (kind === "note" && data.files) data.files = cleanFiles(data.files)
          if (kind === "note") changed.push({ kind, id, data: { id, ...data }, dirty: false })
          else if (kind === "tag") changed.push({ kind, id, data: { name: id, ...data }, dirty: false })
          else if (kind === "view") { const v = mergeView(local?.data as View | undefined, id, data); if (v) changed.push({ kind, id, data: v, dirty: false }) }
          else if (kind === "mark" || kind === "day") { const x = fromServer(kind, id, data); if (x) changed.push({ kind, id, data: x, dirty: false } as Row) }
          else if (kind === "book") { const x = bookFromServer(id, data); if (x) changed.push({ kind, id, data: x, dirty: false }) }
          else if (kind === "quest") { const x = questFromServer(id, data); if (x) changed.push({ kind, id, data: x, dirty: false }) }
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
        if (meta.current.kinds !== KNOWN) await db.setMeta(ns.current, "kinds", (meta.current.kinds = KNOWN))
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

  const views = useMemo(() => liveViews(Object.values(rows).filter((r) => r.kind === "view").map((r) => r.data as View)), [rows])
  const putViews = useCallback((vs: View[]) => { if (vs.length) put(vs.map((v) => ({ kind: "view", id: v.id, data: v, dirty: true }))) }, [put])

  // ---- quest books ----
  const books = useSame(useMemo(() => Object.values(rows).filter((r) => r.kind === "book" && !r.data.deleted).map((r) => r.data as BookRow), [rows]))
  const quests = useSame(useMemo(() => Object.values(rows).filter((r) => r.kind === "quest" && !r.data.deleted).map((r) => r.data as QuestRow), [rows]))
  const ticks = useSame(useMemo(() => Object.values(rows).filter((r) => r.kind === "tick").map((r) => r.data as Tick), [rows]))
  const tickQuest = useCallback((id: string, step: string | null, on: boolean) => {
    const was = rowsRef.current[`tick:${id}`]?.data as Tick | undefined
    put([{ kind: "tick", id, data: step == null ? withDone(was, id, on, Date.now()) : withStep(was, id, step, on, Date.now()), dirty: true }])
  }, [put])
  const ask = useCallback(async (path: string, body?: object) => {
    const token = await access()
    if (!token) return { status: 401, data: null }
    const r = await fetch(`${config.api}${path}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })
    return { status: r.status, data: await r.json().catch(() => null) }
  }, [access])
  const undoAgent = useCallback(async (b: BookRow): Promise<"ok" | "late" | "failed"> => {
    if (!b.change) return "late"
    if (isDemo()) {
      const { demoBefore } = await import("./questDemo")
      await put([{ kind: "book", id: b.id, data: { ...b, change: undefined, updated: b.updated + 1 }, dirty: false }, ...demoBefore().map((d): Row => ({ kind: "quest", id: d.id, data: { ...d, updated: b.updated + 1 }, dirty: false }))])
      return "ok"
    }
    const r = await ask("/quests/undo", { book: b.id, change: b.change.id }).catch(() => null)
    if (r?.status === 200 || r?.status === 409) await syncNow()
    return r?.status === 200 ? "ok" : r?.status === 409 ? "late" : "failed"
  }, [ask, put, syncNow])

  // the demo, with the Chats look on (or turned on): a few more notes and chats to look at (EV0-142), once
  const chatsLook = useChatsLook(), moreDemo = useRef(false)
  useEffect(() => {
    if (mode !== "demo" || !chatsLook || moreDemo.current) return
    moreDemo.current = true
    const more = demoChats()
    seedDemoFiles(more.notes.flatMap((n) => n.files ?? []))
    put([...more.notes.map((n): Row => ({ kind: "note", id: n.id, data: n, dirty: false })), ...more.views.map((v): Row => ({ kind: "view", id: v.id, data: v, dirty: false }))])
  }, [mode, chatsLook, put])

  // ---- day marks ----
  const marks = useMemo(() => Object.values(rows).filter((r) => r.kind === "mark" && !r.data.deleted).map((r) => r.data as DayMark), [rows])
  const days = useMemo(() => {
    const out: Record<string, DayState> = {}
    for (const r of Object.values(rows)) if (r.kind === "day" && !r.data.deleted) out[r.id] = r.data as DayState
    return out
  }, [rows])
  const [crossPast, setCross] = useState(() => prefs.peek("crossPast") !== "off")
  useEffect(() => { prefs.get("crossPast").then((v) => setCross(v !== "off")) }, [])
  const setCrossPast = useCallback((on: boolean) => { setCross(on); prefs.set("crossPast", on ? null : "off") }, [])
  const todayKey = dayKey(Date.now())
  const isCrossed = useCallback((key: string) => crossedOn(key, todayKey, days, crossPast), [todayKey, days, crossPast])
  const putMark = useCallback((m: DayMark) => write([{ kind: "mark", id: m.id, data: cleanMark({ ...m, updated: Date.now() }), dirty: true }]), [write])
  const removeMark = useCallback((id: string) => {
    const m = rowsRef.current[`mark:${id}`]?.data as DayMark | undefined
    return m && !m.deleted ? write([{ kind: "mark", id, data: { ...m, deleted: true, updated: Date.now() }, dirty: true }]) : () => {}
  }, [write])
  const toggleCrossed = useCallback((key: string) => {
    const cur: Record<string, DayState> = {}
    const r = rowsRef.current[`day:${key}`]
    if (r && !r.data.deleted) cur[key] = r.data as DayState
    return write([{ kind: "day", id: key, data: toggledDay(key, dayKey(Date.now()), cur, crossPast, Date.now()), dirty: true }])
  }, [write, crossPast])

  const noteRow = (n: Note): Row => ({ kind: "note", id: n.id, data: n, dirty: true })
  const get = (id: string) => rowsRef.current[`note:${id}`]?.data as Note | undefined

  const add = useCallback((body: string, files?: NoteFile[], day?: number, extra?: { status?: Status; star?: boolean; plan?: Plan }) => {
    const t = Date.now()
    // a status / important from the filter in use comes with the note itself: one step to undo
    const made: Note = { id: newId(), body, created: t, updated: t, ...(files?.length ? { files } : {}), ...(extra?.status ? { status: extra.status } : {}), ...(extra?.star ? { star: true } : {}) }
    const n = extra?.plan ? withPlan(made, extra.plan, t) : day != null ? onDay(made, day) : made
    setLastAdded(n.id)
    setTimeout(() => setLastAdded((x) => (x === n.id ? null : x)), 1800) // only the slide-in + glow
    write([noteRow(n)])
    return n
  }, [write])

  const edit = useCallback((id: string, body: string, files?: NoteFile[], extra?: { status?: Status; star?: boolean }) => {
    const n = get(id)
    if (!n) return () => {}
    const { files: had, ...rest } = n
    const keep = files === undefined ? had : files
    const status = extra?.status && extra.status !== n.status ? extra.status : undefined
    const star = !!extra?.star && !n.star
    if (n.body === body && sameFiles(had, keep) && !status && !star) return () => {}
    const t = Date.now()
    let next: Note = { ...rest, body, ...(keep?.length ? { files: keep } : {}), updated: t }
    if (star) next = withStar(next, true, t)
    if (!status) return write([noteRow(next)])
    // a repeating note set to Done makes its next one in the same step, as setStatus does
    const notes = n.repeat ? Object.values(rowsRef.current).filter((r) => r.kind === "note").map((r) => r.data as Note) : []
    return write(statusRows(n, withStatus(next, status, t), notes, t).map(noteRow))
  }, [write])

  const remove = useCallback((id: string) => {
    const n = get(id)
    return n ? write([noteRow({ ...n, deleted: true, updated: Date.now() })]) : () => {}
  }, [write])

  const removeMany = useCallback((ids: string[]) => {
    const before = ids.map(get).filter((n): n is Note => !!n && !n.deleted)
    return before.length ? write(markDeleted(before, true, Date.now()).map(noteRow)) : () => {}
  }, [write])

  const setStatus = useCallback((id: string, status: Status | undefined) => {
    const n = get(id)
    if (!n || n.status === status) return null
    const t = Date.now()
    const notes = n.repeat ? Object.values(rowsRef.current).filter((r) => r.kind === "note").map((r) => r.data as Note) : []
    const rows = statusRows(n, withStatus(n, status, t), notes, t)
    write(rows.map(noteRow))
    return status === "done" ? rows[1] ?? null : null
  }, [write])

  const setPlan = useCallback((id: string, plan: Plan | null) => {
    const n = get(id)
    return n && !n.deleted ? write([noteRow(plan ? withPlan(n, plan, Date.now()) : withoutPlan(n, Date.now()))]) : () => {}
  }, [write])

  const setStar = useCallback((id: string, on: boolean) => {
    const n = get(id)
    if (n && !n.deleted && !!n.star !== on) write([noteRow(withStar(n, on, Date.now()))])
  }, [write])

  const moveToToday = useCallback((id: string) => {
    const n = get(id), moved = n && !n.deleted ? moveToDay(n, Date.now()) : n
    return n && moved && moved !== n ? write([noteRow(moved)]) : () => {}
  }, [write])

  const toTomorrow = useCallback((id: string) => {
    const n = get(id), moved = n && !n.deleted ? tomorrowOf(n, Date.now()) : n
    return n && moved && moved !== n ? write([noteRow(moved)]) : () => {}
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
    return write([tagRow(tag.toLowerCase(), { state })])
  }, [write]) // eslint-disable-line react-hooks/exhaustive-deps

  const setTagColor = useCallback((tag: string, color: string | undefined) => {
    write([tagRow(tag.toLowerCase(), { color })])
  }, [write]) // eslint-disable-line react-hooks/exhaustive-deps

  const mergeTag = useCallback((from: string, to: string) => {
    const t = Date.now()
    const changed: Row[] = []
    for (const r of Object.values(rowsRef.current)) {
      if (r.kind !== "note" || r.data.deleted) continue
      const body = renameTag(r.data.body, from, to)
      if (body !== r.data.body) changed.push(noteRow({ ...r.data, body, updated: t }))
    }
    return write(changed)
  }, [write])

  // ---- account ----
  // the files' addresses and uploads ask as whoever is signed in (lib/fileLinks)
  filesSession.mode = mode
  filesSession.token = access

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
    setHistory(EMPTY)
    setRows({})
    setMode("signed-out")
    return true
  }, [syncNow, setHistory])

  const deleteAccount = useCallback(async () => {
    if (!tokRef.current) return false
    // no sync while it goes (one that ran after it would write the notes back); wait for one that is under way
    for (let i = 0; running.current && i < 100; i++) await new Promise((r) => setTimeout(r, 100))
    running.current = true
    try {
      const token = await access()
      if (!token) return false
      const r = await fetch(`${config.api}/account/delete`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      })
      if (!r.ok) return false
      forgetEmailAlerts()
      await signOut(true)
      return true
    } catch {
      return false
    } finally {
      running.current = false
    }
  }, [access, signOut])

  const undo = useCallback(() => back("undo"), [back]), redo = useCallback(() => back("redo"), [back])
  const value: Ctx = {
    mode, email: tokens?.email ?? "", via: tokens?.via, notes, tags, views, putViews, marks, days, crossPast, setCrossPast, isCrossed, putMark, removeMark, toggleCrossed, books, quests, ticks, tickQuest, ask, undoAgent, sync, lastAdded,
    add, edit, remove, removeMany, undo: can.undo ? undo : undefined, redo: can.redo ? redo : undefined, setStatus, setPlan, setStar, moveToToday, toTomorrow, setTagColor, setTagState, mergeTag, signedIn, useLocal, signOut, deleteAccount, syncNow,
  }
  return <C.Provider value={value}>{children}</C.Provider>
}
