import { useEffect, type ReactNode } from "react"
import { Platform, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

const WEB_LAYER = Platform.OS === "web" ? ({ willChange: "transform, opacity" } as any) : null
/** web: the reader asked for less motion: no glide or scale (Reanimated then also skips the fade itself) */
const still = () => Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

/** which way a page lies from the one before it in the title row's order (Notes · Board · Recap): 1 = to the right,
 *  -1 = to the left, 0 = the first page, the same one, or one not in the row (Appearance, a tag's page: they call it too). Read once by each page as it opens; the content glides in from
 *  that side (the top bar stays where it is) */
let lastPage: string | null = null
const ORDER = ["timeline", "board", "recap"]
export function pageFrom(page: string): number {
  const a = lastPage == null ? -1 : ORDER.indexOf(lastPage), b = ORDER.indexOf(page)
  lastPage = page
  return a < 0 || b < 0 || a === b ? 0 : b > a ? 1 : -1
}
/** how far new content glides on a page switch or a span switch (px) and for how long (ms) */
export const GLIDE = { dx: 20, ms: 240 }

/** calm entrance for overlays (sheet, menu, toast): fade + a short ease-out glide/scale.
 *  Replaces Reanimated's spring presets, which on the web flash at the end position for a frame and then slide
 *  linearly from off-screen. */
export function Enter({ children, style, dx = 0, dy = 0, scale = 1, duration = 220, delay = 0, layer = true, onLayout, hook }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; dx?: number; dy?: number; scale?: number; duration?: number; delay?: number
  onLayout?: (e: LayoutChangeEvent) => void
  /** keep a GPU layer hint (small overlays); off for whole pages so text stays crisp */
  layer?: boolean
  /** web: data-enter="<hook>" on it (the browser checks find the page's content by it) */
  hook?: string
}) {
  if (still()) { dx = 0; dy = 0; scale = 1 }
  const p = useSharedValue(0)
  useEffect(() => { p.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) })) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.6),
    transform: [{ translateX: (1 - p.value) * dx }, { translateY: (1 - p.value) * dy }, { scale: scale + (1 - scale) * p.value }],
  }))
  return <Animated.View style={[style, layer && WEB_LAYER, st]} onLayout={onLayout} {...(hook ? ({ dataSet: { enter: hook } } as object) : null)}>{children}</Animated.View>
}
