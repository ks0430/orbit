/** the theme's one element (a planet, ink, a crystal…): beside the date, behind Chat, at the right on wide web, under the
 *  Board. The full picture is only mounted (so only fetched) for the active theme; the Appearance page uses the thumbs. */
import { memo, useEffect, useState } from "react"
import { Image, Platform, View, type ImageSourcePropType } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { ELEMENTS, type ThemeId } from "../lib/themes"
import { Orb } from "./Orb"
import { useTheme } from "./ThemeProvider"

type Drawn = "glass" | "classic" | "classic-grey"
type Pic = Exclude<ThemeId, Drawn>
const FULL: Record<Pic, ImageSourcePropType> = {
  eclipse: require("../../assets/elements/eclipse.webp"), saturn: require("../../assets/elements/saturn.webp"), pearl: require("../../assets/elements/pearl.webp"),
  moon: require("../../assets/elements/moon.webp"), blackhole: require("../../assets/elements/blackhole.webp"), ink: require("../../assets/elements/ink.webp"),
  molecule: require("../../assets/elements/molecule.webp"), reaction: require("../../assets/elements/reaction.webp"), crystal: require("../../assets/elements/crystal.webp"),
  ferrofluid: require("../../assets/elements/ferrofluid.webp"), soapfilm: require("../../assets/elements/soapfilm.webp"), snow: require("../../assets/elements/snow.webp"),
}
const THUMB: Record<Pic, ImageSourcePropType> = {
  eclipse: require("../../assets/elements/eclipse-thumb.webp"), saturn: require("../../assets/elements/saturn-thumb.webp"), pearl: require("../../assets/elements/pearl-thumb.webp"),
  moon: require("../../assets/elements/moon-thumb.webp"), blackhole: require("../../assets/elements/blackhole-thumb.webp"), ink: require("../../assets/elements/ink-thumb.webp"),
  molecule: require("../../assets/elements/molecule-thumb.webp"), reaction: require("../../assets/elements/reaction-thumb.webp"), crystal: require("../../assets/elements/crystal-thumb.webp"),
  ferrofluid: require("../../assets/elements/ferrofluid-thumb.webp"), soapfilm: require("../../assets/elements/soapfilm-thumb.webp"), snow: require("../../assets/elements/snow-thumb.webp"),
}
const uri = (id: Pic) => { const s = Image.resolveAssetSource?.(FULL[id]) as { uri?: string } | undefined; return s?.uri ?? (typeof FULL[id] === "string" ? (FULL[id] as unknown as string) : (FULL[id] as { uri?: string })?.uri) }
const seen = new Set<ThemeId>()
const drawn = (id: ThemeId): id is Drawn => !(id in FULL) // no picture to fetch

/** web: fetch and decode a theme's picture before switching to it, so it is part of the cross-fade (never waits long) */
export async function warmElement(id: ThemeId): Promise<void> {
  if (Platform.OS !== "web" || drawn(id) || seen.has(id)) return
  const src = uri(id)
  if (!src) return
  const img = new window.Image()
  img.src = src
  await Promise.race([img.decode().then(() => { seen.add(id) }, () => {}), new Promise<void>((r) => setTimeout(r, 700))])
}

/** the picture itself, `size` px square; fades in the first time it loads */
export const ElementPicture = memo(function ElementPicture({ id, size, thumb }: { id: ThemeId; size: number; thumb?: boolean }) {
  const [ok, setOk] = useState(thumb || drawn(id) || seen.has(id))
  const o = useSharedValue(ok ? 1 : 0)
  useEffect(() => { if (ok) o.value = withTiming(1, { duration: 320, easing: Easing.out(Easing.quad) }) }, [ok, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  if (drawn(id)) return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: "absolute", left: size * 0.1, top: size * 0.1 }}><Orb size={size * 0.8} /></View>
      {!thumb && <View style={{ position: "absolute", left: size * 0.02, top: size * 0.62 }}><Orb dark size={size * 0.26} /></View>}
    </View>
  )
  return (
    <Animated.View style={st}>
      <Image source={(thumb ? THUMB : FULL)[id]} onLoad={() => { if (!thumb) seen.add(id); setOk(true) }} fadeDuration={0} resizeMode="contain" accessibilityElementsHidden aria-hidden style={{ width: size, height: size }} />
    </Animated.View>
  )
})

/** the active theme's element with its body centred on (cx, cy); k = 1 is the size beside the date */
export function ElementAt({ cx, cy, k }: { cx: number; cy: number; k: number }) {
  const t = useTheme()
  if (!t.element) return null
  const { hero: [s0], box: [x0, y0, x1, y1] } = ELEMENTS[t.id]
  const s = s0 * k
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: cx - ((x0 + x1) / 2) * s, top: cy - ((y0 + y1) / 2) * s }}>
      <ElementPicture key={t.id} id={t.id} size={s} />
    </View>
  )
}

/** beside the date on phones */
export function HeroElement({ k = 1, dy = 0 }: { k?: number; dy?: number }) {
  const t = useTheme()
  if (!t.element) return null
  const [s, right, top] = ELEMENTS[t.id].hero
  return (
    <View pointerEvents="none" style={{ position: "absolute", right: right + (s * (1 - k)) / 2 - 24, top: top + dy }}>
      <ElementPicture key={t.id} id={t.id} size={s * k} />
    </View>
  )
}
