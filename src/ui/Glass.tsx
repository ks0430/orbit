import { BlurView } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import type { ReactNode } from "react"
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { useTheme } from "./ThemeProvider"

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
/** Clear Glass's frosted panel: blur + white gradient + soft shadow + faint top highlight; `dark` = smoky glass */
export function Glass({ dark, radius = 30, style, children, shadow = true }: {
  dark?: boolean; radius?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; shadow?: boolean
}) {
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

/** a block of content. Flat themes: nothing around it. Clear Glass: the same content on a glass panel that reaches 12px
 *  past it on each side, so the text keeps its left edge */
export function Surface({ children, style, pad = 14, radius = 24 }: { children: ReactNode; style?: StyleProp<ViewStyle>; pad?: number; radius?: number }) {
  const t = useTheme()
  if (t.surface === "flat") return <View style={style}>{children}</View>
  return <Glass dark={t.dark} radius={radius} style={[{ marginHorizontal: -12, paddingHorizontal: 12, paddingVertical: pad }, style]}>{children}</Glass>
}
