import { BlurView } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, type ReactNode } from "react"
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { usePhone } from "./compact"
import { OnTone, useTheme } from "./ThemeProvider"

const G_SHADOW = "0px 16px 36px rgba(50,60,80,0.12)"
const DK_SHADOW = "0px 18px 40px rgba(20,24,30,0.30)"
const LIGHT = ["rgba(250,251,253,0.86)", "rgba(240,242,246,0.74)"] as const
const DARK = ["rgba(36,40,47,0.96)", "rgba(20,22,26,0.94)"] as const
// without a live blur (web, Android) the panel is a touch more solid so the orb behind doesn't show a hard edge
const LIGHT_SOLID = ["rgba(250,251,253,0.96)", "rgba(242,244,247,0.92)"] as const
const DARK_SOLID = ["rgba(36,40,47,0.995)", "rgba(20,22,26,0.99)"] as const
// live blur only on iOS: on the web every backdrop-filter is re-painted on each animation frame (the main cause of
// jank when switching views on a phone browser); Android's blur is weak anyway
export const LIVE_BLUR = Platform.OS === "ios"
// 160deg / 135deg as start-end points
const G160 = { start: { x: 0.33, y: 0 }, end: { x: 0.67, y: 1 } }
const G135 = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }

// zIndex 0 + -1: the glass layers stay inside this panel and under its content (on the web an svg or textarea is not positioned)
const FLAT_DARK = "#24272E"
/** Clear Glass's frosted panel (Classic Grey: a solid one): blur + white gradient + soft shadow + faint top highlight; `dark` = smoky glass */
export function Glass({ dark, radius = 30, style, children, shadow = true }: {
  dark?: boolean; radius?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; shadow?: boolean
}) {
  if (useTheme().classic?.flat) return <View style={[{ borderRadius: radius }, shadow && { boxShadow: dark ? "0px 6px 18px rgba(28,31,36,0.14)" : "0px 3px 12px rgba(28,31,36,0.05)" }, style, { backgroundColor: dark ? FLAT_DARK : "#FFFFFF" }]}>{children}</View>
  return (
    <View style={[{ borderRadius: radius, zIndex: 0 }, shadow && { boxShadow: dark ? DK_SHADOW : G_SHADOW }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden", zIndex: -1 }]}>
        {LIVE_BLUR && <BlurView intensity={dark ? 30 : 45} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={LIVE_BLUR ? (dark ? DARK : LIGHT) : dark ? DARK_SOLID : LIGHT_SOLID} {...(dark ? G135 : G160)} style={StyleSheet.absoluteFill} />
        <View style={{ position: "absolute", top: 0, left: radius * 0.5, right: radius * 0.5, height: 1, backgroundColor: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.7)" }} />
      </View>
      {children}
    </View>
  )
}

/** Classic's panel: white glass (smoky on a dark page, or with `smoke`), and what is on it in the panel's own colours */
export function Panel({ smoke, children, ...box }: { smoke?: boolean; radius?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; shadow?: boolean }) {
  const { classic } = useTheme()
  const tone = smoke ? classic!.smoke : classic!.panel
  return <Glass dark={tone.dark} {...box}><OnTone tone={tone}>{children}</OnTone></Glass>
}

/** Classic: smoky layer that fades in over a light panel (an open session) instead of swapping white → black in one frame */
export function DarkVeil({ on, radius = 30 }: { on: boolean; radius?: number }) {
  const flat = useTheme().classic?.flat
  const o = useSharedValue(on ? 1 : 0)
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 220, easing: Easing.out(Easing.quad) }) }, [on, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden", zIndex: -1 }, st]}>
      {flat ? <View style={[StyleSheet.absoluteFill, { backgroundColor: FLAT_DARK }]} /> : <LinearGradient colors={DARK_SOLID} {...G135} style={StyleSheet.absoluteFill} />}
    </Animated.View>
  )
}

/** a block of content. Flat themes: nothing around it. Clear Glass: the same content on a glass panel that reaches 12px
 *  past it on each side, so the text keeps its left edge */
export function Surface({ children, style, pad = 14, radius = 24 }: { children: ReactNode; style?: StyleProp<ViewStyle>; pad?: number; radius?: number }) {
  const t = useTheme()
  const phone = usePhone()
  if (t.classic) return <Panel radius={radius + 2} style={[{ marginHorizontal: phone ? -12 : -6, paddingHorizontal: phone ? 16 : 20, paddingVertical: pad }, style]}>{children}</Panel>
  if (t.surface === "flat") return <View style={style}>{children}</View>
  return <Glass dark={t.dark} radius={radius} style={[{ marginHorizontal: -12, paddingHorizontal: 12, paddingVertical: pad }, style]}>{children}</Glass>
}
