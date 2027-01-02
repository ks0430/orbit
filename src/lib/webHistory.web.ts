/** The browser's history (EV0-141). Expo Router keeps its own list of entries, each with an id in `history.state`, and
 *  writes the address after every change. It adds an entry only for a new screen on its stack, and a stack of whole
 *  notes pages would keep every one of them drawn. So a step is added here: a second browser entry under the SAME
 *  router id, whose address the router then goes on to write itself (`setParams`, `replace`). Going back to such an entry:
 *    · notes → notes: the page takes the address itself and stays mounted (`setPage`, lib/usePageUrl); the router does
 *      not hear of it, and is told the parameters afterwards
 *    · any other move: the router sees its own id with another address, and opens that address
 *  What lies over a page (a picture, a PDF, search, the phones' side menu) is an entry with the same address and `layer`
 *  in its state: Back closes it. Closed by hand, that entry is stepped back over, and a step asked for meanwhile waits. */
import { router } from "expo-router"
import { useEffect, useRef } from "react"

const demo = /[?&]demo=1(&|$)/.test(location.search)
export const stay = (href: string) => (demo && !/[?&]demo=1/.test(href) ? `${href}${href.includes("?") ? "&" : "?"}demo=1` : href)

type Page = { /** the address changed under the page: take it. False = it is not this page's */ take: () => boolean; /** write what is waiting, now */ flush: () => void }
let page: Page | null = null
export const setPage = (p: Page) => { page = p; return () => { if (page === p) page = null } }

/** pages that take their own parameters back (the chats' `list`, a chat's `files`): all are asked, before the router */
type Take = (path: string, query: URLSearchParams) => boolean
const own = new Set<Take>()
export function useTakesBack(take: Take) {
  const cb = useRef(take)
  cb.current = take
  useEffect(() => { const f: Take = (p, q) => cb.current(p, q); own.add(f); return () => { own.delete(f) } }, [])
}

/** the next notes page opens by Back or Forward: its bare address means the defaults, not "as it was left" */
let returning = false
export const takeReturning = () => { const r = returning; returning = false; return r }

// ---- a step back of our own: `history.go` answers later, with a popstate ----
let going: ReturnType<typeof setTimeout> | null = null
const waiting: (() => void)[] = []
const arrived = () => {
  if (going) clearTimeout(going)
  going = null
  while (!going && waiting.length) waiting.shift()!()
}
export function stepBack(n: number) {
  if (going) return void waiting.push(() => stepBack(n))
  going = setTimeout(arrived, 400) // it never came (there was nothing to go back to)
  history.go(-n)
}
/** now, or once our own step back has arrived */
export const whenStill = (f: () => void) => { if (going) waiting.push(f); else f() }

// ---- what lies over the page ----
type Layer = { close: () => void }
const layers: Layer[] = []
/** everything over the page goes, with its entries (another page opens from the side menu) */
export function dropLayers() {
  const n = layers.length
  if (!n) return
  layers.splice(0).forEach((l) => l.close())
  stepBack(n)
}

/** how many steps were added: the same number as before = the last one is still that one, or was gone back over */
let added = 0
export const steps = () => added
/** a step of the history at `url`, under the router's id */
export const addEntry = (url: string) => { added++; history.pushState({ id: history.state?.id }, "", url) }
/** the same entry, another address */
export const setEntry = (url: string) => history.replaceState(history.state, "", url)

export function openPage(href: string) {
  page?.flush()
  dropLayers()
  whenStill(() => {
    returning = false
    addEntry(stay(href))
    router.replace(stay(href) as never)
  })
}
export function openOver(href: string) {
  page?.flush()
  dropLayers()
  whenStill(() => router.push(stay(href) as never))
}

/** the same page with other parameters (undefined = gone from the address); it stays mounted */
export function sayParams(params: Record<string, string | string[] | undefined>, step: boolean) {
  if (step) dropLayers()
  whenStill(() => {
    const q = new URLSearchParams(location.search)
    for (const [k, v] of Object.entries(params)) { if (typeof v === "string") q.set(k, v); else { q.delete(k); v?.forEach((x) => q.append(k, x)) } }
    const s = q.toString()
    ;(step ? addEntry : setEntry)(`${location.pathname}${s ? `?${s}` : ""}`)
    router.setParams(params as never)
  })
}

export function useBackCloses(open: boolean, close: () => void) {
  const cb = useRef(close)
  cb.current = close
  useEffect(() => {
    if (!open) return
    const me: Layer = { close: () => cb.current() }
    let gone = false
    whenStill(() => {
      if (gone) return
      layers.push(me)
      history.pushState({ ...history.state, layer: layers.length }, "", location.href)
    })
    return () => {
      gone = true
      const i = layers.indexOf(me)
      if (i >= 0) stepBack(layers.splice(i).length) // closed by hand (Back has taken it off the list already)
    }
  }, [open])
}

// before the router's own listener (capture): what is ours never reaches it
window.addEventListener("popstate", (e) => {
  if (going) { e.stopImmediatePropagation(); return arrived() }
  // Back with something open over the page: that closes. The address is the same then, and nobody has more to do; after
  // a long way back (the button's own list) it is another one, and goes on as any other
  const depth = Number(history.state?.layer) || 0
  layers.splice(depth).reverse().forEach((l) => l.close())
  returning = !page && location.pathname === "/"
  const q = new URLSearchParams(location.search)
  if (page?.take() || [...own].map((take) => take(location.pathname, q)).some(Boolean)) e.stopImmediatePropagation()
}, true)
