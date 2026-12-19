import { useEffect, type ReactNode } from "react"
import { Platform, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

const WEB_LAYER = Platform.OS === "web" ? ({ willChange: "transform, opacity" } as any) : null

/** calm entrance for overlays (sheet, menu, toast): fade + a short ease-out glide/scale.
 *  Replaces Reanimated's spring presets, which on the web flash at the end position for a frame and then slide
 *  linearly from off-screen. */
export function Enter({ children, style, dx = 0, dy = 0, scale = 1, duration = 220, delay = 0, layer = true, onLayout }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; dx?: number; dy?: number; scale?: number; duration?: number; delay?: number
  onLayout?: (e: LayoutChangeEvent) => void
  /** keep a GPU layer hint (small overlays); off for whole pages so text stays crisp */
  layer?: boolean
}) {
  const p = useSharedValue(0)
  useEffect(() => { p.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) })) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.6),
    transform: [{ translateX: (1 - p.value) * dx }, { translateY: (1 - p.value) * dy }, { scale: scale + (1 - scale) * p.value }],
  }))
  return <Animated.View style={[style, layer && WEB_LAYER, st]} onLayout={onLayout}>{children}</Animated.View>
}
