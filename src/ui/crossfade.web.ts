/** web: the browser's own cross-fade between the old and the new look (View Transitions); without it the look just changes */
// @ts-expect-error react-dom ships without types here
import { flushSync } from "react-dom"

export const crossfade: ((run: () => void) => void) | null = (run) => {
  const d = document as Document & { startViewTransition?: (f: () => void) => { finished: Promise<void>; ready: Promise<void> } }
  if (!d.startViewTransition || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return run()
  const t = d.startViewTransition(() => flushSync(run))
  t.ready.catch(() => {})
  t.finished.catch(() => {})
}
