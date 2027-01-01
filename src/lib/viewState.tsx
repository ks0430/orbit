/** The view in use and the filter, for every page: the title shows the view, the menu switches it, the filter button
 *  changes it (ui/ViewSheets). The views themselves are rows of the store (they sync); which one is in use, the filter
 *  of the moment and the span of "All notes" / "Important" are kept on this device (prefs). With no view in use each
 *  span has its own filter of the moment (lib/spanFilters, EV0-112); a view's filter (and its changes) is kept apart, so
 *  going back to All notes brings the span's own one back. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import type { Span } from "./calendar"
import { useT } from "./lang"
import { newId } from "./notes"
import { prefs } from "./prefs"
import { filterOf, readSpanFilters, storeSpanFilters, withSpanFilter, type SpanFilters } from "./spanFilters"
import { useStore } from "./store"
import { IMPORTANT, isEmpty, moveView, nextOrder, NO_FILTER, sameFilter, storedFilter, uniqueName, withSpan, type Filter, type View, type ViewPicture } from "./views"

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
  /** what narrows the notes now (on the span in use) */
  filter: Filter
  /** what narrows the notes on this span: the view's filter, else the span's own (the page asks for the span it draws) */
  filterAt(span: Span): Filter
  /** the span on the page (its filter is the one the sheets change) */
  atSpan(span: Span): void
  /** the filter was changed since the view was opened */
  edited: boolean
  setFilter(f: Filter): void
  /** switch to a view (null = All notes): its filter, and (`jump`) the span it was left in */
  pick(id: string | null): void
  /** web, an address opened or stepped back to (EV0-141): this view with this filter (null = the view's own), or with no
   *  such view the filter on this span. Nothing moves to another span */
  restore(id: string | null, filter: Filter | null, span: Span): void
  /** the span the view in use was left in (undefined = none kept) */
  spanNow(): Span | undefined
  /** the span to go to after a switch; `n` changes each time */
  jump: { n: number; span?: Span } | null
  /** the span in use now (remembered for the view in use) */
  rememberSpan(span: Span): void
  /** a new view of this filter, opened at once */
  save(name: string, filter: Filter): View
  /** `picture` and `pinned`: the Chats look (EV0-142) */
  update(id: string, patch: { name?: string; filter?: Filter; picture?: ViewPicture | null; pinned?: boolean }): void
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
    return web ? { ...readFilters(f, old, v, prefs.peek("spanFilters")), active: v || null, spans: sps } : null
  })
  const [ready, setReady] = useState(!!first)
  const [active, setActive] = useState<string | null>(first?.active ?? null)
  // the filter of the view in use (changed or not); with no view, each span's own (`perSpan`)
  const [viewFilter, setFilterRaw] = useState<Filter>(first?.filter ?? NO_FILTER)
  const [perSpan, setPerSpan] = useState<SpanFilters>(first?.perSpan ?? {})
  const perSpanRef = useRef(perSpan)
  const [span, setSpan] = useState<Span>("day")
  const spanRef = useRef(span)
  const [jump, setJump] = useState<Ctx["jump"]>(null)
  const [panel, open] = useState<Panel>(null)
  // the spans of All notes and Important (a saved view keeps its own, in its row)
  const spans = useRef<Record<string, Span>>(first?.spans ?? {})
  const lastSpan = useRef<Span | undefined>(undefined)

  useEffect(() => {
    if (first) return
    Promise.all([prefs.get("filter"), prefs.get("tagFilter"), prefs.get("view"), prefs.get("viewSpans"), prefs.get("spanFilters")]).then(([f, old, v, sp, sf]) => {
      const r = readFilters(f, old, v, sf)
      setFilterRaw(r.filter)
      perSpanRef.current = r.perSpan
      setPerSpan(r.perSpan)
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
  // a view that is gone (deleted on another device, another account): back to All notes, the span's own filter
  const gone = ready && active != null && !current && s.mode !== "loading"
  const filterAt = (sp: Span) => (current ? viewFilter : filterOf(perSpan, sp))
  const filter = filterAt(span)
  const edited = !!current && !sameFilter(current.filter, viewFilter)

  // "filter" = the view's filter of the moment (with a view in use only); the spans' own ones are in "spanFilters"
  const keep = (f: Filter, id: string | null) => {
    prefs.set("filter", !id || isEmpty(f) ? null : JSON.stringify(f))
    prefs.set("tagFilter", null)
    prefs.set("view", id)
  }
  /** the span's own filter (stored at once: it changes rarely) */
  const putSpan = (sp: Span, f: Filter) => {
    const next = withSpanFilter(perSpanRef.current, sp, f)
    if (next === perSpanRef.current) return
    perSpanRef.current = next
    setPerSpan(next)
    prefs.set("spanFilters", storeSpanFilters(next))
  }
  const atSpan = useCallback((sp: Span) => { spanRef.current = sp; setSpan(sp) }, [])
  const setFilter = useCallback((f: Filter) => {
    if (current && !isEmpty(f)) {
      // a view in use: changed, not saved (the span's own filter stays as it was)
      setFilterRaw(f)
      keep(f, active)
      return
    }
    // no view: the span's own filter. A view's filter cleared is All notes again, with nothing on this span
    putSpan(spanRef.current, f)
    if (active != null) { setActive(null); setFilterRaw(NO_FILTER); keep(NO_FILTER, null) }
  }, [active, current]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const restore = useCallback((id: string | null, f: Filter | null, sp: Span) => {
    const v = id === IMPORTANT ? { filter: IMPORTANT_FILTER } : find(id)
    const on = v ? id : null, vf = v ? f ?? v.filter : NO_FILTER
    setActive(on)
    setFilterRaw(vf)
    keep(vf, on)
    if (!v) putSpan(sp, f ?? NO_FILTER)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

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

  const update = useCallback((id: string, patch: { name?: string; filter?: Filter; picture?: ViewPicture | null; pinned?: boolean }) => {
    const v = find(id)
    if (!v) return
    const name = patch.name?.trim() ? patch.name.trim() : v.name
    const others = viewsRef.current.filter((x) => x.id !== id)
    const next: View = { ...v, name: name === v.name ? name : uniqueName(name, others), ...(patch.filter ? { filter: patch.filter } : {}), ...(patch.picture !== undefined ? { picture: patch.picture } : {}), ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}), updated: Date.now() }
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
    ready, views: s.views, active: current ? active : null, current, filter, filterAt, atSpan, edited, setFilter, pick, restore, jump, spanNow, rememberSpan, save, update, remove, move, panel, open,
  }
  return <C.Provider value={value}>{children}</C.Provider>
}

/** what is stored: the view's filter (with a view in use) and each span's own. Before EV0-112 "filter" was one for every
 *  span: with no view in use it becomes each span's own, until something per span is stored */
function readFilters(f: string | null, old: string | null, view: string | null, sf: string | null): { filter: Filter; perSpan: SpanFilters } {
  const stored = storedFilter(f, old)
  const perSpan = readSpanFilters(sf, view ? null : stored)
  if (sf == null && Object.keys(perSpan).length) prefs.set("spanFilters", storeSpanFilters(perSpan))
  return { filter: view ? stored : NO_FILTER, perSpan }
}
