import { useEffect, useState, type ReactNode } from "react"
import { Platform, View } from "react-native"
import Animated, { KeyboardState, useAnimatedKeyboard, useAnimatedStyle } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Background, type Balls } from "./Background"
import { Enter } from "./Enter"

const editable = (el: Element | null) =>
  !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["button", "checkbox", "radio"].includes((el as HTMLInputElement).type)) || (el as HTMLElement).isContentEditable)

/**
 * web: the screen fills the whole page (fixed, full height: the background runs under Safari's bars, no seam).
 * Only while the phone keyboard is open (a text field has focus and the visible part shrank a lot) does it
 * shrink to the visible part, so the composer stays above the keyboard. iOS Safari can report a stale
 * visualViewport after the keyboard closes, so the shrink needs a focused field, not just a small viewport.
 */
export function useWebKeyboardBox() {
  const [box, setBox] = useState<{ h: number; top: number } | null>(null)
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !window.visualViewport) return
    const v = window.visualViewport
    let raf = 0
    const f = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const kb = editable(document.activeElement) && v.height < window.innerHeight - 120
        setBox((b) => (kb ? (b && b.h === v.height && b.top === v.offsetTop ? b : { h: v.height, top: v.offsetTop }) : null))
      })
    }
    f()
    v.addEventListener("resize", f)
    v.addEventListener("scroll", f)
    document.addEventListener("focusin", f)
    document.addEventListener("focusout", f)
    return () => {
      cancelAnimationFrame(raf)
      v.removeEventListener("resize", f)
      v.removeEventListener("scroll", f)
      document.removeEventListener("focusin", f)
      document.removeEventListener("focusout", f)
    }
  }, [])
  return box
}

// wide browsers: the page reads as one centred column (like a chat / reading view); the background stays full width
export const COLUMN_MAX = 960
const COLUMN = { flex: 1, width: "100%", maxWidth: COLUMN_MAX, alignSelf: "center" } as const
/** left edge of the centred column in window coordinates (overlays such as the menu anchor to it) */
export const columnLeft = (windowWidth: number) => Math.max(0, (windowWidth - COLUMN_MAX) / 2)

export function Screen({ children, balls, still }: { children: ReactNode; /** Classic: which page's two balls */ balls?: Balls
  /** web: no entrance for the whole page: it came from a page of the title row (Notes · Board · Recap), the top bar
   *  stays where it was and the page glides its own content in */
  still?: boolean }) {
  const kb = useWebKeyboardBox()
  const inner = (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <Background balls={balls} />
      {/* web page switch: the new page fades in with a short rise (native uses the Stack's own fade) */}
      {Platform.OS === "web" ? still ? <View style={COLUMN}>{children}</View> : <Enter dy={12} duration={280} layer={false} style={COLUMN}>{children}</Enter> : children}
    </View>
  )
  if (Platform.OS === "web")
    return <View style={[{ position: "fixed", left: 0, right: 0 } as any, kb ? { top: kb.top, height: kb.h } : { top: 0, bottom: 0 }]}>{inner}</View>
  return <NativeKeyboardBox>{inner}</NativeKeyboardBox>
}

/** native: the page's bottom follows the keyboard frame by frame on the UI thread, so the composer rises together
 *  with the keyboard (KeyboardAvoidingView only moved it after the keyboard had finished sliding in) */
function NativeKeyboardBox({ children }: { children: ReactNode }) {
  const kb = useAnimatedKeyboard()
  const inset = useSafeAreaInsets().bottom
  // a keyboard reported as closed never keeps its space (Android can leave a stale height when the input unmounts)
  const st = useAnimatedStyle(() => ({ paddingBottom: kb.state.value === KeyboardState.CLOSED ? 0 : Math.max(0, kb.height.value - inset) }))
  return <Animated.View style={[{ flex: 1 }, st]}>{children}</Animated.View>
}
