/** where the element sits when it isn't beside the date: low left behind Chat, at the right on wide web, low right in
 *  Search. It stays still while the content scrolls over it. Put it first inside a flex: 1 area. */
import { useEffect, useState } from "react"
import { StyleSheet } from "react-native"
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { ELEMENTS } from "../lib/themes"
import { ASIDE, useDims } from "./compact"
import { ElementAt } from "./Element"
import { Enter } from "./Enter"
import { useTheme } from "./ThemeProvider"
import { EDGE } from "./theme"

export function Backdrop({ place, crowded = false, shown = true, dim = false }: {
  /** aside = right column (wide) · chat · corner = low right */
  place: "aside" | "chat" | "corner"
  /** Chat on phones: the bubbles reach down to it, so it moves into the margin they leave free */
  crowded?: boolean
  shown?: boolean
  /** fades it out for a while, so controls that open over it stay readable */
  dim?: boolean
}) {
  const t = useTheme()
  const { phone } = useDims()
  const o = useSharedValue(dim ? 0 : 1)
  useEffect(() => { o.value = withTiming(dim ? 0 : 1, { duration: 260 }) }, [dim, o])
  const fade = useAnimatedStyle(() => ({ opacity: o.value }))
  const [a, setA] = useState({ w: 0, h: 0 })
  const { hero: [s0], box: [x0, y0, x1, y1] } = ELEMENTS[t.id]
  const half = (k: number) => ({ w: ((x1 - x0) * s0 * k) / 2, h: ((y1 - y0) * s0 * k) / 2 })
  let k = 1, cx = 0, cy = 0
  // phones: it keeps its distance to the bottom, so it stands in a box at the bottom and needs only the width. The area's
  // height changes on every frame the keyboard moves; following it here drew it again each frame (EV0-111)
  const low = phone && (place === "chat" || place === "corner")
  if (place === "chat" && phone) {
    k = 1.05
    const b = half(k)
    cy = LOW - 10 - b.h
    // free space beside the widest bubble (270 + its margin): the limb shows there, never under words
    cx = crowded ? a.w - 290 - 10 - b.w : 13 + b.w
  } else if (place === "corner" && phone) {
    k = 1.79
    cx = a.w - 100; cy = LOW - 70
  } else {
    k = Math.min(1.96, (ASIDE - 24) / (2 * half(1).w))
    const b = half(k)
    cx = place === "chat" ? EDGE + 8 + b.w : a.w - EDGE - Math.max(b.w, 160) + 10
    cy = Math.max(b.h + 20, Math.min(a.h - b.h - 30, place === "chat" ? a.h * 0.6 : Math.min(a.h * 0.42, 330)))
  }
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]} onLayout={(e) => {
      const { width: w, height: h } = e.nativeEvent.layout
      setA((x) => (x.w === w && (low || x.h === h) ? x : { w, h }))
    }}>
      {a.w > 0 && shown && t.element && (
        <Enter key={`${place}${crowded}`} duration={320} layer style={low ? BOTTOM : StyleSheet.absoluteFill}><ElementAt cx={cx} cy={cy} k={k} /></Enter>
      )}
    </Animated.View>
  )
}

/** phones: the box at the bottom of the area the element stands in (its centre is measured from the box's top) */
const LOW = 400
const BOTTOM = { position: "absolute", left: 0, right: 0, bottom: 0, height: LOW } as const
