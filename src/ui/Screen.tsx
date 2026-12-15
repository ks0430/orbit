import { useEffect, useState, type ReactNode } from "react"
import { KeyboardAvoidingView, Platform, View } from "react-native"
import { Background, type OrbSpec } from "./Background"

/** on the web the visible part of the page shrinks when the phone keyboard opens: keep the screen inside it */
function useWebViewport() {
  const [vv, setVv] = useState<{ h: number; top: number } | null>(null)
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !window.visualViewport) return
    const v = window.visualViewport
    const f = () => setVv({ h: v.height, top: v.offsetTop })
    f()
    v.addEventListener("resize", f)
    v.addEventListener("scroll", f)
    return () => {
      v.removeEventListener("resize", f)
      v.removeEventListener("scroll", f)
    }
  }, [])
  return vv
}

export function Screen({ orbs, children }: { orbs?: OrbSpec[]; children: ReactNode }) {
  const vv = useWebViewport()
  const inner = (
    <View style={{ flex: 1, overflow: "hidden" }}>
      <Background orbs={orbs} />
      {children}
    </View>
  )
  if (Platform.OS === "web")
    return <View style={vv ? { position: "absolute", left: 0, right: 0, top: vv.top, height: vv.h } : { flex: 1 }}>{inner}</View>
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {inner}
    </KeyboardAvoidingView>
  )
}
