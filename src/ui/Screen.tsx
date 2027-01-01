import { useEffect, useState, type ReactNode } from "react"
import { Keyboard, Platform, View } from "react-native"
import Animated, { KeyboardState, useAnimatedKeyboard, useAnimatedReaction, useAnimatedStyle, useSharedValue } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { backingHeight, backingRadius, KEYBOARD_BACKING } from "../lib/keyboard"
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

export function Screen({ children, balls, still, full }: { children: ReactNode; /** Classic: which page's two balls */ balls?: Balls
  /** web: no entrance for the whole page: it came from a page of the title row (Notes · Board · Recap), the top bar
   *  stays where it was and the page glides its own content in */
  still?: boolean
  /** web: as wide as the window, no column (the Chats look) */
  full?: boolean }) {
  const kb = useWebKeyboardBox()
  const inner = (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <Background balls={balls} />
      {/* web page switch: the new page fades in with a short rise (native uses the Stack's own fade) */}
      {Platform.OS === "web" ? full ? <View style={{ flex: 1 }}>{children}</View> : still ? <View style={COLUMN}>{children}</View> : <Enter dy={12} duration={280} layer={false} style={COLUMN}>{children}</Enter> : children}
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
  // the system's own word that the keyboard has gone: on Android tablets (a floating or split keyboard, closing it with
  // Back) the frame-by-frame height can stay at its last value, and the writing box was left up in the middle
  const up = useSharedValue(1)
  // a keyboard that starts to open is believed at once (on the UI thread, so nothing waits for JS)
  useAnimatedReaction(() => kb.state.value, (now, was) => { if (now === KeyboardState.OPENING && was !== now) up.value = 1 })
  useEffect(() => {
    const hide = Keyboard.addListener("keyboardDidHide", () => { up.value = 0 })
    // a floating keyboard covers nothing: it gets no room under the page
    // (and a keyboard that opened without saying so frame by frame still gets its room, late but never covering the box)
    const show = Keyboard.addListener("keyboardDidShow", (e) => { up.value = (e?.endCoordinates?.height ?? 0) < 80 ? 0 : 1 })
    return () => { hide.remove(); show.remove() }
  }, [up])
  // a keyboard reported as closed never keeps its space (Android can leave a stale height when the input unmounts)
  const st = useAnimatedStyle(() => ({ paddingBottom: kb.state.value === KeyboardState.CLOSED || !up.value ? 0 : Math.max(0, kb.height.value - inset) }))
  // iOS: a light backing exactly under the keyboard (its height, frame by frame), so the see-through light keyboard
  // reads light on a dark page too (lib/keyboard). It never reaches above the keyboard, so it covers nothing of the page
  const backing = useAnimatedStyle(() => ({ height: backingHeight(OS, kb.state.value !== KeyboardState.CLOSED && !!up.value, kb.height.value) }))
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={[{ flex: 1 }, st]}>{children}</Animated.View>
      {Platform.OS === "ios" && <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: KEYBOARD_BACKING, borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS }, backing]} />}
    </View>
  )
}
const OS = Platform.OS, RADIUS = backingRadius(Platform.OS, Platform.Version)
