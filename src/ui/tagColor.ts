/** tag colours in the UI: the store's picked colours (or the hashed palette colour) plus light / dark variants */
import { useCallback } from "react"
import { tagColor } from "../lib/notes"
import { useStore } from "../lib/store"

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`

/** the colour at alpha a */
export const tint = (c: string, a: number) => `rgba(${rgb(c).join(",")},${a})`
/** mixed toward black by f (text on light panels) */
export const shade = (c: string, f: number) => hex(rgb(c).map((v) => v * (1 - f)))
/** mixed toward white by f (text on dark panels) */
export const lighten = (c: string, f: number) => hex(rgb(c).map((v) => v + (255 - v) * f))

/** tag → its colour (user-picked or automatic) */
export function useTagColor() {
  const tags = useStore().tags
  return useCallback((tag: string) => tagColor(tag, tags), [tags])
}

/** chip colours: tinted background + readable text, on a light or dark panel ("solid" = filled, white text) */
export function chipColors(c: string, on: "light" | "dark" | "solid") {
  if (on === "solid") return { bg: c, fg: "#fff" }
  if (on === "dark") return { bg: tint(c, 0.3), fg: lighten(c, 0.55) }
  return { bg: tint(c, 0.16), fg: shade(c, 0.3) }
}

/** a #tag written inside the text */
export const inlineTagColor = (c: string, dark?: boolean) => (dark ? lighten(c, 0.4) : shade(c, 0.18))
