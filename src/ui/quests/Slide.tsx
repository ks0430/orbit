/** the quest's panel (from the right) or sheet (from below): it slides in, and out with what it showed last */
import { useEffect, useRef, useState, type ReactNode } from "react"
import type { StyleProp, ViewStyle } from "react-native"
import Animated from "react-native-reanimated"

const MS = 260
export function Slide({ open, still, from, style, children, onHeight }: { open: boolean; still: boolean; from: "right" | "bottom"; style: StyleProp<ViewStyle>; children: ReactNode; onHeight?: (h: number) => void }) {
  const [there, setThere] = useState(open)
  const last = useRef(children)
  if (open) last.current = children
  useEffect(() => {
    if (open) return setThere(true)
    const t = setTimeout(() => { setThere(false); last.current = null }, still ? 0 : MS)
    return () => clearTimeout(t)
  }, [open, still])
  if (!open && !there) return null
  const away = { transform: [from === "right" ? { translateX: "100%" } : { translateY: "100%" }] }, here = { transform: [from === "right" ? { translateX: 0 } : { translateY: 0 }] }
  const how = still ? null : ({ animationName: open ? { from: away, to: here } : { from: here, to: away }, animationDuration: MS, animationTimingFunction: open ? "ease-out" : "ease-in", animationFillMode: "both" } as object)
  return <Animated.View pointerEvents={open ? "auto" : "none"} aria-hidden={!open} onLayout={onHeight && ((e) => { if (open) onHeight(e.nativeEvent.layout.height) })} style={[style, how]}>{last.current}</Animated.View>
}
