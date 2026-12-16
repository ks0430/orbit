import { LinearGradient } from "expo-linear-gradient"
import { createElement, memo } from "react"
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native"
import Svg, { Circle } from "react-native-svg"
import { alpha, veil } from "../lib/themes"
import { useLook } from "./ThemeProvider"

// web: painted once on its own GPU layer, so scrolling or animating on top never re-paints it
const OWN_LAYER = Platform.OS === "web" ? ({ willChange: "transform", transform: [{ translateZ: 0 }], overflow: "hidden" } as any) : null

/** faint still stars (Moon and Black hole) */
const Stars = memo(function Stars({ w, h }: { w: number; h: number }) {
  let seed = 8
  const r = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
  const n = Math.min(260, Math.round((w * h) / 3800))
  return (
    <Svg width={w} height={h}>
      {Array.from({ length: n }, (_, i) => <Circle key={i} cx={Math.round(r() * w)} cy={Math.round(r() * h)} r={0.4 + 0.6 * r() ** 3} fill="#fff" opacity={0.12 + 0.45 * r()} />)}
    </Svg>
  )
})

/** the page: a plain colour (with stars on two dark themes), Clear Glass's grey gradient, or the user's photo */
export function Background() {
  const { theme: t, look, photoUrl } = useLook()
  const { width: w, height: h } = useWindowDimensions()
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.page }, OWN_LAYER]}>
      {t.surface === "glass" && t.bgMode === "theme" && (
        <LinearGradient colors={["#DFE3E9", "#C9CFD8", "#B9C0CA"]} locations={[0, 0.55, 1]} start={{ x: 0.33, y: 0 }} end={{ x: 0.67, y: 1 }} style={StyleSheet.absoluteFill} />
      )}
      {t.stars && <Stars w={w} h={h} />}
      {t.photo && photoUrl && Platform.OS === "web" && (
        <>
          {createElement("img", { src: photoUrl, alt: "", draggable: false, style: {
            position: "absolute", left: -2 * t.photo.blur, top: -2 * t.photo.blur, width: `calc(100% + ${4 * t.photo.blur}px)`, height: `calc(100% + ${4 * t.photo.blur}px)`,
            objectFit: "cover", filter: t.photo.blur ? `blur(${t.photo.blur}px)` : undefined,
          } })}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(veil(look.photo!.avg), t.photo.dim) }]} />
        </>
      )}
    </View>
  )
}
