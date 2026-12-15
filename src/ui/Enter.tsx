import { useEffect, type ReactNode } from "react"
import { Platform, type StyleProp, type ViewStyle } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

const WEB_LAYER = Platform.OS === "web" ? ({ willChange: "transform, opacity" } as any) : null

/** calm entrance for overlays (sheet, menu, toast): fade + a short ease-out glide/scale.
 *  Replaces Reanimated's spring presets, which on the web flash at the end position for a frame and then slide
 *  linearly from off-screen. */
export function Enter({ children, style, dy = 0, scale = 1, duration = 220, delay = 0 }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; dy?: number; scale?: number; duration?: number; delay?: number
}) {
  const p = useSharedValue(0)
  useEffect(() => { p.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) })) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.6),
    transform: [{ translateY: (1 - p.value) * dy }, { scale: scale + (1 - scale) * p.value }],
  }))
  return <Animated.View style={[style, WEB_LAYER, st]}>{children}</Animated.View>
}
