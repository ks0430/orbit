/** The browser's history (EV0-141), for the web only: webHistory.web.ts. In the apps the pages change as they always
 *  did, and there is no browser Back. */
import { router } from "expo-router"

/** to another page of the title row (Notes, Board, Recap): it takes this page's place on the screen. Web: and it is a
 *  step of the browser's history, so Back returns */
export const openPage = (href: string) => router.replace(href as never)
/** a page over this one (a tag's, Appearance): the system's back closes it */
export const openOver = (href: string) => router.push(href as never)
/** web: now, or once a step back of our own has arrived */
export const whenStill = (f: () => void) => f()
/** web: the address with what must stay in it (?demo=1) */
export const stay = (href: string) => href
/** web: while `open`, the browser's Back closes it (`close`) and stays on the page */
export const useBackCloses = (_open: boolean, _close: () => void) => {}
