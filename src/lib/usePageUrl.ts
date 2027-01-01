/** The notes page and its address (EV0-141): only the web has one (usePageUrl.web.ts). */
import type { PageNow, Params, UrlPage } from "./pageUrl"

export type PageUrl = {
  now: PageNow
  today: number
  /** the filter's sheet is open: the ticks made in it are one step */
  panel: boolean
  /** the saved views there are (one that is gone is not a page to come back to) */
  views: readonly string[]
  /** Back or Forward: show this page */
  show: (p: UrlPage) => void
}
/** the page the address asks for as the notes page opens, or null: it opens as it was left */
export const pageAtOpen = (_q: Params, _today: number): UrlPage | null => null
/** keeps the address in step with the page; gives `aim`: Month is on its way to this month (‹ ›, the calendar) */
export const usePageUrl = (_: PageUrl): ((month: number | null) => void) => noAim
const noAim = () => {}
