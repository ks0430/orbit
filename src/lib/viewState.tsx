/** The view in use and the filter, for every page: the title shows the view, the menu switches it, the filter button
 *  changes it (ui/ViewSheets). The views themselves are rows of the store (they sync); which one is in use, the filter
 *  of the moment and the span of "All notes" / "Important" are kept on this device (prefs). */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import type { Span } from "./calendar"
import { useT } from "./lang"
import { newId } from "./notes"
import { prefs } from "./prefs"
import { useStore } from "./store"
import { IMPORTANT, isEmpty, moveView, nextOrder, NO_FILTER, sameFilter, storedFilter, uniqueName, withSpan, type Filter, type View } from "./views"

/** what is open: the filter, the list of views to edit, a new view, or one view's editor */
export type Panel = null | { k: "filter" } | { k: "list" } | { k: "edit"; id: string | null; filter?: Filter; back?: "list" }

type Ctx = {
  /** prefs read: the view in use is known */
  ready: boolean
  views: View[]
  /** the view in use: a saved one, the built-in Important (IMPORTANT), or null = All notes */
  active: string | null
  /** its name and filter (null = All notes) */
  current: { id: string; name: string; filter: Filter; builtIn?: boolean } | null
  /** what narrows the notes now */
  filter: Filter
  /** the filter was changed since the view was opened */
  edited: boolean
  setFilter(f: Filter): void
  /** switch to a view (null = All notes): its filter, and (`jump`) the span it was left in */
  pick(id: string | null): void
  /** the span the view in use was left in (undefined = none kept) */
  spanNow(): Span | undefined
  /** the span to go to after a switch; `n` changes each time */
  jump: { n: number; span?: Span } | null
  /** the span in use now (remembered for the view in use) */
  rememberSpan(span: Span): void
  /** a new view of this filter, opened at once */
  save(name: string, filter: Filter): View
  update(id: string, patch: { name?: string; filter?: Filter }): void
  remove(id: string): void
  move(id: string, dir: -1 | 1): void
  panel: Panel
  open(p: Panel): void
}

const C = createContext<Ctx | null>(null)
export const useViews = () => useContext(C)!

const IMPORTANT_FILTER: Filter = { tags: [], statuses: [], star: true }

export function ViewsProvider({ children }: { children: ReactNode }) {
  const s = useStore()
  const importantName = useT().t.important
  // the web reads the saved filter and view at once (lib/prefs: peek), so the first frame is already narrowed;
  // the apps read them a moment later
  const [first] = useState(() => {
    const f = prefs.peek("filter"), old = prefs.peek("tagFilter"), v = prefs.peek("view"), sp = prefs.peek("viewSpans")
    const web = typeof localStorage !== "undefined"
    let sps: Record<string, Span> = {}
    try { sps = sp ? JSON.parse(sp) : {} } catch {}
    return web ? { filter: storedFilter(f, old), active: v || null, spans: sps } : null
  })
  const [ready, setReady] = useState(!!first)
  const [active, setActive] = useState<string | null>(first?.active ?? null)
  const [filter, setFilterRaw] = useState<Filter>(first?.filter ?? NO_FILTER)
  const [jump, setJump] = useState<Ctx["jump"]>(null)
  const [panel, open] = useState<Panel>(null)
  // the spans of All notes and Important (a saved view keeps its own, in its row)
  const spans = useRef<Record<string, Span>>(first?.spans ?? {})
  const lastSpan = useRef<Span | undefined>(undefined)

  useEffect(() => {
    if (first) return
    Promise.all([prefs.get("filter"), prefs.get("tagFilter"), prefs.get("view"), prefs.get("viewSpans")]).then(([f, old, v, sp]) => {
      setFilterRaw(storedFilter(f, old))
      setActive(v || null)
      try { spans.current = sp ? JSON.parse(sp) : {} } catch {}
      setReady(true)
    })
  }, [])

  const viewsRef = useRef(s.views)
  viewsRef.current = s.views
  const find = (id: string | null) => (id ? viewsRef.current.find((v) => v.id === id) : undefined)
  const current = useMemo(() => {
    if (active === IMPORTANT) return { id: IMPORTANT, name: importantName, filter: IMPORTANT_FILTER, builtIn: true }
    const v = active ? s.views.find((x) => x.id === active) : undefined
    return v ? { id: v.id, name: v.name, filter: v.filter } : null
  }, [active, s.views, importantName])
  // a view that is gone (deleted on another device, another account): back to All notes, keeping the filter it had
  const gone = ready && active != null && !current && s.mode !== "loading"
  const edited = !!current && !sameFilter(current.filter, filter)

  const keep = (f: Filter, id: string | null) => {
    prefs.set("filter", isEmpty(f) ? null : JSON.stringify(f))
    prefs.set("tagFilter", null)
    prefs.set("view", id)
  }
  const setFilter = useCallback((f: Filter) => {
    setFilterRaw(f)
    // an empty filter is All notes again
    const id = isEmpty(f) ? null : active
    if (id !== active) setActive(id)
    keep(f, id)
  }, [active])

  const pick = useCallback((id: string | null) => {
    const f = id === IMPORTANT ? IMPORTANT_FILTER : id ? find(id)?.filter ?? NO_FILTER : NO_FILTER
    setActive(id)
    setFilterRaw(f)
    keep(f, id)
    const v = id && id !== IMPORTANT ? find(id) : undefined
    // a view not yet left in any span takes the one in use (a date span: Files is kept on this device)
    if (v && !v.span && lastSpan.current && lastSpan.current !== "files") s.putViews([withSpan(v, lastSpan.current, Date.now())])
    const span = v ? (spans.current[v.id] === "files" ? "files" : v.span) : spans.current[id ?? "all"]
    setJump((j) => ({ n: (j?.n ?? 0) + 1, span }))
  }, [s.putViews]) // eslint-disable-line react-hooks/exhaustive-deps

  const rememberSpan = useCallback((span: Span) => {
    lastSpan.current = span
    const v = active && active !== IMPORTANT ? find(active) : undefined
    if (v) {
      // a saved view: its row (synced; the API keeps the date spans only) holds the date span, Files is marked here
      const files = spans.current[v.id] === "files"
      if (span === "files" || files) {
        const { [v.id]: _, ...rest } = spans.current
        spans.current = span === "files" ? { ...rest, [v.id]: "files" } : rest
        if (files !== (span === "files")) prefs.set("viewSpans", JSON.stringify(spans.current))
      }
      if (span === "files") return
      const next = withSpan(v, span, Date.now())
      if (next !== v) s.putViews([next])
    } else if (!gone && spans.current[active ?? "all"] !== span) {
      spans.current = { ...spans.current, [active ?? "all"]: span }
      prefs.set("viewSpans", JSON.stringify(spans.current))
    }
  }, [active, gone, s.putViews]) // eslint-disable-line react-hooks/exhaustive-deps

  const spanNow = () => (active && active !== IMPORTANT ? (spans.current[active] === "files" ? "files" : find(active)?.span) : spans.current[active ?? "all"])

  const save = useCallback((name: string, f: Filter) => {
    const t = Date.now()
    const sp = lastSpan.current
    const v: View = { id: newId(), name: uniqueName(name, viewsRef.current), filter: f, order: nextOrder(viewsRef.current), updated: t, ...(sp && sp !== "files" ? { span: sp } : {}) }
    if (sp === "files") { spans.current = { ...spans.current, [v.id]: "files" }; prefs.set("viewSpans", JSON.stringify(spans.current)) }
    s.putViews([v])
    setActive(v.id)
    setFilterRaw(f)
    keep(f, v.id)
    return v
  }, [s.putViews]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback((id: string, patch: { name?: string; filter?: Filter }) => {
    const v = find(id)
    if (!v) return
    const name = patch.name?.trim() ? patch.name.trim() : v.name
    const others = viewsRef.current.filter((x) => x.id !== id)
    const next: View = { ...v, name: name === v.name ? name : uniqueName(name, others), ...(patch.filter ? { filter: patch.filter } : {}), updated: Date.now() }
    s.putViews([next])
    // the view in use takes its new filter at once
    if (id === active && patch.filter) { setFilterRaw(patch.filter); keep(patch.filter, id) }
  }, [active, s.putViews]) // eslint-disable-line react-hooks/exhaustive-deps

  const remove = useCallback((id: string) => {
    const v = find(id)
    if (!v) return
    s.putViews([{ ...v, deleted: true, updated: Date.now() }])
    if (id === active) pick(null)
  }, [active, pick, s.putViews]) // eslint-disable-line react-hooks/exhaustive-deps

  const move = useCallback((id: string, dir: -1 | 1) => s.putViews(moveView(viewsRef.current, id, dir, Date.now())), [s.putViews]) // eslint-disable-line react-hooks/exhaustive-deps

  const value: Ctx = {
    ready, views: s.views, active: current ? active : null, current, filter, edited, setFilter, pick, jump, spanNow, rememberSpan, save, update, remove, move, panel, open,
  }
  return <C.Provider value={value}>{children}</C.Provider>
}
