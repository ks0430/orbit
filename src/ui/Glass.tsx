import { BlurView } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, type ReactNode } from "react"
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { rgb } from "../lib/colour"
import { usePhone } from "./compact"
import { OnTone, useTheme } from "./ThemeProvider"

const G_SHADOW = "0px 16px 36px rgba(50,60,80,0.12)"
const DK_SHADOW = "0px 18px 40px rgba(20,24,30,0.30)"
const LIGHT = ["rgba(250,251,253,0.86)", "rgba(240,242,246,0.74)"] as const
const DARK = ["rgba(36,40,47,0.96)", "rgba(20,22,26,0.94)"] as const
// without a live blur (web, Android) the panel is a touch more solid so the orb behind doesn't show a hard edge
const LIGHT_SOLID = ["rgba(250,251,253,0.96)", "rgba(242,244,247,0.92)"] as const
const DARK_SOLID = ["rgba(36,40,47,0.995)", "rgba(20,22,26,0.99)"] as const
// Classic, light boxes the user chose over a dark page: as solid as the smoky glass (see Classic.dense)
const LIGHT_DENSE = ["rgba(250,251,253,0.995)", "rgba(242,244,247,0.99)"] as const
// live blur only on iOS: on the web every backdrop-filter is re-painted on each animation frame (the main cause of
// jank when switching views on a phone browser); Android's blur is weak anyway
export const LIVE_BLUR = Platform.OS === "ios"
// 160deg / 135deg as start-end points
const G160 = { start: { x: 0.33, y: 0 }, end: { x: 0.67, y: 1 } }
const G135 = { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }

/** a box colour of the user's choice as frosted glass: the same soft fall from top to bottom, and as see-through, as the
 *  white and the smoky glass (whose colours are the middle of their two stops) */
function frost(c: string, dark: boolean, dense: boolean, even = false) {
  const d = even ? 0 : dark ? 8 : 4, [a0, a1] = even ? [0.995, 0.99] : LIVE_BLUR ? (dark ? [0.96, 0.94] : [0.86, 0.74]) : dark || dense ? [0.995, 0.99] : [0.96, 0.92]
  const at = (k: number, a: number) => `rgba(${rgb(c).map((v) => Math.max(0, Math.min(255, v + k))).join(",")},${a})`
  return [at(d, a0), at(-d, a1)] as const
}

// zIndex 0 + -1: the glass layers stay inside this panel and under its content (on the web an svg or textarea is not positioned)
const FLAT_DARK = "#24272E"
/** Clear Glass's frosted panel (Classic Grey: a solid one): blur + white gradient + soft shadow + faint top highlight; `dark` = smoky glass.
 *  Classic with a box colour chosen: the glass that is as dark as the boxes is a box, and has that colour */
export function Glass({ dark, radius = 30, style, children, shadow = true, fill: own, data, corner }: {
  dark?: boolean; radius?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; shadow?: boolean
  /** web data-* attributes (checks find the chat bubbles by them) */
  data?: Record<string, string>
  /** a colour of its own (a chat bubble, look.bubble): solid and even, so it is one colour and
   *  what is on it reads as well everywhere; null = the stock white / smoky glass, whatever the boxes' colour */
  fill?: string | null
  /** a corner of its own (a chat bubble's small one, EV0-142) */
  corner?: ViewStyle
}) {
  const c = useTheme().classic
  const fill = own !== undefined ? own : c?.fill && !!dark === c.panel.dark ? c.fill : null
  const ds = data ? ({ dataSet: data } as object) : null
  if (c?.flat) return <View {...ds} style={[{ borderRadius: radius, ...corner }, shadow && { boxShadow: dark ? "0px 6px 18px rgba(28,31,36,0.14)" : "0px 3px 12px rgba(28,31,36,0.05)" }, style, { backgroundColor: fill ?? (dark ? FLAT_DARK : "#FFFFFF") }]}>{children}</View>
  return (
    <View {...ds} style={[{ borderRadius: radius, ...corner, zIndex: 0 }, shadow && { boxShadow: dark ? DK_SHADOW : G_SHADOW }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, ...corner, overflow: "hidden", zIndex: -1 }]}>
        {LIVE_BLUR && <BlurView intensity={dark ? 30 : 45} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={fill ? frost(fill, !!dark, !!c?.dense, own != null) : LIVE_BLUR ? (dark ? DARK : LIGHT) : dark ? DARK_SOLID : c?.dense ? LIGHT_DENSE : LIGHT_SOLID} {...(dark ? G135 : G160)} style={StyleSheet.absoluteFill} />
        <View style={{ position: "absolute", top: 0, left: radius * 0.5, right: radius * 0.5, height: 1, backgroundColor: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.7)" }} />
      </View>
      {children}
    </View>
  )
}

export const BUBBLE_DATA = { chatbubble: "1" }
const DOWN = { start: { x: 0, y: 0 }, end: { x: 0, y: 1 } }
/** a chat bubble's box in the look's bubble style (theme.bubbleFace, EV0-105). Never an outline: none / lighter = the
 *  theme's own bubble (Clear Glass and Classic: their glass in the bubble colour; the plain themes: solid, with `edge`, a
 *  ring in the page's colour that parts it from the element behind); glow = the same with a faint halo; glass = a
 *  see-through fill, lighter at the top, with a thin light line inside the top edge */
export function BubbleBox({ radius = 20, style, edge, corner, children }: { radius?: number; corner?: ViewStyle; style?: StyleProp<ViewStyle>; edge?: string; children?: ReactNode }) {
  const t = useTheme(), b = t.bubble, f = t.bubbleFace
  const data = { ...BUBBLE_DATA, bubblestyle: f.style }
  if (f.glass) return (
    <View {...({ dataSet: data } as object)} style={[{ borderRadius: radius, ...corner, zIndex: 0 }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, ...corner, overflow: "hidden", zIndex: -1 }]}>
        <LinearGradient colors={f.glass} {...DOWN} style={StyleSheet.absoluteFill} />
        <View style={{ position: "absolute", top: 0, left: radius * 0.6, right: radius * 0.6, height: 1, backgroundColor: f.hi! }} />
      </View>
      {children}
    </View>
  )
  if (t.surface === "glass") return <Glass dark={b.dark} fill={b.bg} data={data} radius={radius} corner={corner} style={[style, f.glow ? { boxShadow: f.glow } : null]}>{children}</Glass>
  // the halo's ring first: it lies over the page-coloured ring
  const shadow = [f.glow, edge].filter(Boolean).join(", ") || undefined
  return <View {...({ dataSet: data } as object)} style={[{ borderRadius: radius, ...corner }, style, { backgroundColor: b.bg, boxShadow: shadow }]}>{children}</View>
}
/** a chat bubble: every one alike, in the colour of look.bubble (theme.bubble), and what is in it in the bubble's colours */
export function Bubble({ children, ...box }: { radius?: number; corner?: ViewStyle; edge?: string; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const { bubble } = useTheme()
  return <BubbleBox {...box}><OnTone tone={bubble}>{children}</OnTone></BubbleBox>
}

/** Classic's panel: white glass (smoky on a dark page, or with `smoke`), and what is on it in the panel's own colours */
export function Panel({ smoke, children, ...box }: { smoke?: boolean; corner?: ViewStyle; radius?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; shadow?: boolean }) {
  const { classic } = useTheme()
  const tone = smoke ? classic!.smoke : classic!.panel
  return <Glass dark={tone.dark} {...box}><OnTone tone={tone}>{children}</OnTone></Glass>
}

/** Classic: smoky layer that fades in over a light panel (an open session) instead of swapping white → black in one frame.
 *  Over dark boxes of the user's choice it is the white one: what is open stands out there too */
export function DarkVeil({ on, radius = 30 }: { on: boolean; radius?: number }) {
  const c = useTheme().classic, flat = c?.flat, light = !!c?.own && !c.smoke.dark
  const o = useSharedValue(on ? 1 : 0)
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 220, easing: Easing.out(Easing.quad) }) }, [on, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden", zIndex: -1 }, st]}>
      {flat ? <View style={[StyleSheet.absoluteFill, { backgroundColor: light ? "#FFFFFF" : FLAT_DARK }]} /> : <LinearGradient colors={!light ? DARK_SOLID : c!.dense ? LIGHT_DENSE : LIGHT_SOLID} {...(light ? G160 : G135)} style={StyleSheet.absoluteFill} />}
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
