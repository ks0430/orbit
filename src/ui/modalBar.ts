/** iOS: the status bar while a Modal is open follows the surface behind the clock (see lib/statusBar) */
import { useCallback, useEffect, useRef, useState } from "react"
import { Platform, StatusBar as RNStatusBar } from "react-native"
import { barFor, MODAL_BAR_DELAY, modalBarSteps, type BarStep } from "../lib/statusBar"

const ios = Platform.OS === "ios"
/** the page's style, kept up to date by the app's root (app/_layout): what the bar returns to after a modal */
let pageDark = false
export const setPageBarDark = (dark: boolean) => { pageDark = dark }

const send = (s: BarStep) => RNStatusBar.setBarStyle(s === "default" ? "default" : s === "light" ? "light-content" : "dark-content", false)

/** `open`: the modal is wanted; `surfaceDark`: what stands behind the clock while it is open (undefined = the page,
 *  e.g. a dimmed page under a sheet). Returns `held`: keep the Modal hidden for now (iOS: one short wait while the bar is
 *  readied), and `onShow` for the Modal. Elsewhere `held` is always false and nothing is sent. */
export function useModalBar(open: boolean, surfaceDark?: boolean): { held: boolean; onShow?: () => void } {
  const [ready, setReady] = useState(false)
  const dark = useRef(surfaceDark)
  dark.current = surfaceDark
  useEffect(() => {
    if (!ios) return
    if (!open) { setReady(false); return }
    send(modalBarSteps(false, false).before)
    const t = setTimeout(() => setReady(true), MODAL_BAR_DELAY)
    return () => {
      clearTimeout(t)
      send(barFor(pageDark)) // closed (or gone): the page's own style again
    }
  }, [open])
  const onShow = useCallback(() => { send(barFor(dark.current ?? pageDark)) }, [])
  // the surface changed while open (a theme switch): ask again
  useEffect(() => { if (ios && open && ready) send(barFor(surfaceDark ?? pageDark)) }, [surfaceDark]) // eslint-disable-line react-hooks/exhaustive-deps
  return ios ? { held: open && !ready, onShow } : { held: false }
}
