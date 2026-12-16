/** type styles. Colours come from the theme (useTheme in ThemeProvider) */
import { Platform, type TextStyle, type ViewStyle } from "react-native"

type W = 200 | 300 | 400 | 500 | 600 | 700
const INTER: Record<W, string> = {
  200: "Inter_200ExtraLight", 300: "Inter_300Light", 400: "Inter_400Regular",
  500: "Inter_500Medium", 600: "Inter_600SemiBold", 700: "Inter_700Bold",
}
const web = Platform.OS === "web"

/** Inter (numbers, Latin labels). On the web Chinese falls back to Noto Sans SC; on phones to the system font. */
export function inter(w: W, size: number, extra?: TextStyle): TextStyle {
  return web
    ? { fontFamily: "Inter, 'Noto Sans SC', system-ui, sans-serif", fontWeight: String(w) as TextStyle["fontWeight"], fontSize: size, ...extra }
    : { fontFamily: INTER[w], fontSize: size, ...extra }
}
/** what --words holds (set by ThemeProvider): the font of text that is often Chinese. Classic has Noto Sans SC first */
export const WORDS_FONT = { plain: "Inter, 'Noto Sans SC', system-ui, sans-serif", classic: "'Noto Sans SC', Inter, system-ui, sans-serif" }
const WORDS = `var(--words, ${WORDS_FONT.plain})`
/** text that is often Chinese: Inter + Noto Sans SC on the web, the system font (PingFang / Noto) on phones */
export function cjk(w: W, size: number, extra?: TextStyle): TextStyle {
  return web ? { ...inter(w, size), fontFamily: WORDS, ...extra } : { fontWeight: String(w) as TextStyle["fontWeight"], fontSize: size, ...extra }
}

/** times and small labels */
export const small = (color: string, extra?: TextStyle) => inter(400, 12, { color, letterSpacing: 0.24, fontVariant: ["tabular-nums"], ...extra })

/** the page margin: text, hairlines and the composer all start here */
export const EDGE = 24
export const NO_RING = web ? ({ outlineStyle: "none" } as object) : null
/** cut off what sticks out. On the web never "hidden": such a box can still be scrolled (by focus, by finding text) and then
 *  its content stays shifted. CLIP_Y = only above and below, for boxes that open and close */
export const CLIP = (web ? { overflow: "clip" } : { overflow: "hidden" }) as ViewStyle
export const CLIP_Y = (web ? { overflowX: "visible", overflowY: "clip" } : { overflow: "hidden" }) as ViewStyle
