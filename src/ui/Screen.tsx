import { useEffect, useState, type ReactNode } from "react"
import { KeyboardAvoidingView, Platform, View } from "react-native"
import { Background, type OrbSpec } from "./Background"
import { Enter } from "./Enter"

const editable = (el: Element | null) =>
  !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["button", "checkbox", "radio"].includes((el as HTMLInputElement).type)) || (el as HTMLElement).isContentEditable)

/**
 * web: the screen fills the whole page (fixed, full height: the background runs under Safari's bars, no seam).
 * Only while the phone keyboard is open (a text field has focus and the visible part shrank a lot) does it
 * shrink to the visible part, so the composer stays above the keyboard. iOS Safari can report a stale
 * visualViewport after the keyboard closes, so the shrink needs a focused field, not just a small viewport.
 */
function useWebKeyboardBox() {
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
export const COLUMN_MAX = 760
const COLUMN = { flex: 1, width: "100%", maxWidth: COLUMN_MAX, alignSelf: "center" } as const
/** left edge of the centred column in window coordinates (overlays such as the menu anchor to it) */
export const columnLeft = (windowWidth: number) => Math.max(0, (windowWidth - COLUMN_MAX) / 2)

export function Screen({ orbs, children }: { orbs?: OrbSpec[]; children: ReactNode }) {
  const kb = useWebKeyboardBox()
  const inner = (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <Background orbs={orbs} />
      {/* web page switch: the new page fades in with a short rise (native uses the Stack's own fade) */}
      {Platform.OS === "web" ? <Enter dy={12} duration={280} layer={false} style={COLUMN}>{children}</Enter> : children}
    </View>
  )
  if (Platform.OS === "web")
    return <View style={[{ position: "fixed", left: 0, right: 0 } as any, kb ? { top: kb.top, height: kb.h } : { top: 0, bottom: 0 }]}>{inner}</View>
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {inner}
    </KeyboardAvoidingView>
  )
}
