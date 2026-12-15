import { BlurView } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, type ReactNode } from "react"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { DK_SHADOW, G_SHADOW } from "./theme"

const LIGHT = ["rgba(250,251,253,0.86)", "rgba(240,242,246,0.74)"] as const
const DARK = ["rgba(36,40,47,0.96)", "rgba(20,22,26,0.94)"] as const
// without a live blur (web, Android) the panel is a touch more solid so the orb behind doesn't show a hard edge
const LIGHT_SOLID = ["rgba(250,251,253,0.96)", "rgba(242,244,247,0.92)"] as const
const DARK_SOLID = ["rgba(36,40,47,0.995)", "rgba(20,22,26,0.99)"] as const
// live blur only on iOS: on the web every backdrop-filter is re-painted on each animation frame (the main cause of
// jank when switching views on a phone browser); Android's blur is weak anyway
const LIVE_BLUR = Platform.OS === "ios"
// 160deg / 135deg as start-end points
const G160 = { start: { x: 0.33, y: 0 }, end: { x: 0.67, y: 1 } }
const G135 = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }

// zIndex 0 + -1: the glass layers stay inside this panel and under its content (on the web an svg or textarea is not positioned)
/** frosted glass panel without outline: blur + white gradient + soft shadow + faint top highlight; `dark` = smoky glass */
export function Glass({ dark, radius = 30, style, children, blur = true, shadow = true }: {
  dark?: boolean; radius?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; blur?: boolean; shadow?: boolean
}) {
  return (
    <View style={[{ borderRadius: radius, zIndex: 0 }, shadow && { boxShadow: dark ? DK_SHADOW : G_SHADOW }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden", zIndex: -1 }]}>
        {blur && LIVE_BLUR && <BlurView intensity={dark ? 30 : 45} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={blur && LIVE_BLUR ? (dark ? DARK : LIGHT) : dark ? DARK_SOLID : LIGHT_SOLID} {...(dark ? G135 : G160)} style={StyleSheet.absoluteFill} />
        <View style={{ position: "absolute", top: 0, left: radius * 0.5, right: radius * 0.5, height: 1, backgroundColor: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.7)" }} />
      </View>
      {children}
    </View>
  )
}

/** smoky layer that fades in over a light panel (an open session) instead of swapping white → black in one frame */
export function DarkVeil({ on, radius = 30 }: { on: boolean; radius?: number }) {
  const o = useSharedValue(on ? 1 : 0)
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 220, easing: Easing.out(Easing.quad) }) }, [on])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden", zIndex: -1 }, st]}>
      <LinearGradient colors={DARK_SOLID} {...G135} style={StyleSheet.absoluteFill} />
    </Animated.View>
  )
}
