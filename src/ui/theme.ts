import { Platform, type TextStyle } from "react-native"

export const C = {
  text: "#1c1f24",
  sub: "#4a5160",
  faint: "#5d6575",
  line: "rgba(28,31,36,.15)",
  darkSub: "#9aa2b0",
  ink: "#1c1f24",
}

export const G_SHADOW = "0px 16px 36px rgba(50,60,80,0.12)"
export const DK_SHADOW = "0px 18px 40px rgba(20,24,30,0.30)"
export const BTN_SHADOW = "0px 2px 8px rgba(0,0,0,0.08)"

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
/** body text that is often Chinese: Noto Sans SC on the web, the system font (PingFang / Noto) on phones */
export function cjk(w: W, size: number, extra?: TextStyle): TextStyle {
  return web
    ? { fontFamily: "'Noto Sans SC', Inter, system-ui, sans-serif", fontWeight: String(w) as TextStyle["fontWeight"], fontSize: size, ...extra }
    : { fontWeight: String(w) as TextStyle["fontWeight"], fontSize: size, ...extra }
}

export const T = {
  time: inter(500, 11, { color: C.sub, fontVariant: ["tabular-nums"] }),
  body: cjk(400, 15, { lineHeight: 22.5, color: C.text }),
  small: inter(300, 13, { color: C.sub }),
  big: inter(200, 46, { letterSpacing: -1.5, color: C.text, lineHeight: 50 }),
  lab: inter(500, 9.5, { letterSpacing: 1.7, color: C.sub }),
}
