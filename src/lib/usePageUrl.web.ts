/** The notes page and its address (EV0-141, web). The page's state stays where it was (useState, lib/viewState); this
 *  writes it to the address a moment after it changed, and hands the address back on Back and Forward.
 *  A step of the history = something the reader did that changes the address. Everything else corrects the entry in
 *  place: the landing, a saved view that is gone, midnight, Month scrolled by hand. Nothing runs on a letter or a
 *  scroll: only when the parts of `now` change. */
import { router, useFocusEffect, useNavigation } from "expo-router"
import { useCallback, useEffect, useRef } from "react"
import { chatsOn } from "./chatsPref"
import { decodePage, encodePage, PAGE_KEYS, pageQuery, readQuery, saysPage, type Params, type UrlPage } from "./pageUrl"
import type { PageUrl } from "./usePageUrl"
import { addEntry, setEntry, setPage, stepBack, takeReturning, whenStill } from "./webHistory.web"

/** a view picked moves the span one drawing later: both are one step */
const SOON = 40
/** the page is landing (the saved view's span, the stored layout): corrections, not steps */
const LANDING = 400
/** Month scrolled by hand: the address follows once it stands */
const SETTLED = 300

export function pageAtOpen(q: Params, today: number): UrlPage | null {
  const back = takeReturning()
  return back || (saysPage(q) && !q.from) ? decodePage(q, today) : null // `from`: a Recap bar, with the filter in use
}

export function usePageUrl(p: PageUrl): (month: number | null) => void {
  const nav = useNavigation()
  const last = useRef(p)
  last.current = p
  const m = useRef({
    /** the page the address says now, and what the reader had chosen then */
    key: pageQuery(readQuery(location.search)), chosen: "", saved: null as string | null,
    quietTill: Date.now() + LANDING,
    /** the filter's sheet: where its first tick stepped from (the next ones change that step) */
    sheet: null as string | null,
    aim: null as number | null, aimTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  }).current

  const chosenNow = () => { const { scope, date, view, allView, saved, filter } = last.current.now; return JSON.stringify([scope, date, view, allView, saved, filter, scope === "month" ? m.aim : null]) }

  const write = useRef(() => {}), plan = useRef((_ms: number) => {})
  write.current = () => {
    clearTimeout(m.timer)
    m.timer = undefined
    if (!nav.isFocused() || location.pathname !== "/") return // under Appearance: when it is back in front
    const { now, today, panel, views } = last.current
    const q = encodePage(m.aim == null ? now : { ...now, month: m.aim }, today, chatsOn()), key = pageQuery(q), chosen = chosenNow()
    const gone = m.saved != null && !views.includes(m.saved)
    // the first write is always the landing, however late it comes (a slow device): never a step; the quiet starts again
    const first = m.chosen === ""
    if (first) m.quietTill = Date.now() + LANDING
    const acted = !first && chosen !== m.chosen && Date.now() > m.quietTill && !gone
    m.chosen = chosen
    m.saved = now.saved
    const before = m.key
    const full = readQuery(location.search)
    if (key !== before || full.from) {
      const step = acted && m.sheet == null
      if (step && panel) m.sheet = before
      m.key = key
      const keep = new URLSearchParams(location.search)
      for (const k of [...PAGE_KEYS, "from", ...(step ? ["session"] : [])]) keep.delete(k)
      const search = [key, keep.toString()].filter(Boolean).join("&")
      ;(step ? addEntry : setEntry)(search ? `/?${search}` : "/")
      router.setParams({ ...q, from: undefined, ...(step ? { session: undefined } : {}) } as never)
    }
    if (!panel && m.sheet != null) {
      const from = m.sheet
      m.sheet = null
      if (from === m.key) stepBack(1) // ticked and unticked: no step
    }
  }
  plan.current = (ms) => {
    clearTimeout(m.timer)
    m.timer = setTimeout(() => whenStill(() => write.current()), ms)
  }

  const take = useRef((): boolean => false)
  take.current = () => {
    if (!nav.isFocused() || location.pathname !== "/") return false
    const q = readQuery(location.search), key = pageQuery(q)
    if (key === m.key) return false
    m.key = key
    m.sheet = null
    m.aim = null
    clearTimeout(m.aimTimer)
    m.quietTill = Date.now() + SOON * 4
    last.current.show(decodePage(q, last.current.today))
    router.setParams({ ...Object.fromEntries([...PAGE_KEYS, "from", "session"].map((k) => [k, undefined])), ...q } as never)
    plan.current(SOON)
    return true
  }

  useEffect(() => {
    const off = setPage({ take: () => take.current(), flush: () => { if (m.timer !== undefined) write.current() } })
    return () => { off(); clearTimeout(m.timer); clearTimeout(m.aimTimer) }
  }, [m])
  // in front again (Appearance closed): the address may have been chosen from the back button's list
  useFocusEffect(useCallback(() => { if (!take.current()) plan.current(SOON) }, []))

  const { now, today, panel, views } = p
  const { scope, date, view, allView, saved, edited, filter, month } = now
  useEffect(() => plan.current(chosenNow() === m.chosen && scope === "month" ? SETTLED : SOON),
    [scope, date, view, allView, saved, edited, filter, month, today, panel, views.length]) // eslint-disable-line react-hooks/exhaustive-deps

  return useCallback((to) => {
    if (to == null) return
    m.aim = to
    clearTimeout(m.aimTimer)
    m.aimTimer = setTimeout(() => { // it has arrived: what is in sight counts again
      const written = chosenNow() === m.chosen
      m.aim = null
      if (written) m.chosen = chosenNow()
      plan.current(SOON)
    }, 1100)
    plan.current(0)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}
