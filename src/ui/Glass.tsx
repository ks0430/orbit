import { BlurView } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import type { ReactNode } from "react"
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { DK_SHADOW, G_SHADOW } from "./theme"

const LIGHT = ["rgba(250,251,253,0.86)", "rgba(240,242,246,0.74)"] as const
const DARK = ["rgba(36,40,47,0.96)", "rgba(20,22,26,0.94)"] as const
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
        {blur && Platform.OS !== "android" && <BlurView intensity={dark ? 30 : 45} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={dark ? DARK : LIGHT} {...(dark ? G135 : G160)} style={StyleSheet.absoluteFill} />
        <View style={{ position: "absolute", top: 0, left: radius * 0.5, right: radius * 0.5, height: 1, backgroundColor: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.7)" }} />
      </View>
      {children}
    </View>
  )
}
