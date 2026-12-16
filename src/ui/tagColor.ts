/** tag colours in the UI. Tags are neutral (white chip, ink text, grey dot) until the user picks a colour (a palette
 *  one or any custom #RRGGBB); then the picked colour plus light / dark variants, pushed until they read well
 *  (see lib/colour: readable / textOn), so even a pale yellow or near-black custom colour stays legible. */
import { useCallback } from "react"
import { DARK_BG, LIGHT_BG, lighten, readable, rgb, shade, textOn } from "../lib/colour"
import { tagColor } from "../lib/notes"
import { useStore } from "../lib/store"
import { C } from "./theme"

export { lighten, shade }
/** the colour at alpha a */
export const tint = (c: string, a: number) => `rgba(${rgb(c).join(",")},${a})`

/** tag → its picked colour, or undefined (neutral) */
export function useTagColor() {
  const tags = useStore().tags
  return useCallback((tag: string) => tagColor(tag, tags), [tags])
}

/** chip colours on a light or dark panel ("solid" = filled). Neutral: white chip / subtle glass on dark */
export function chipColors(c: string | undefined, on: "light" | "dark" | "solid"): { bg: string; fg: string; shadow?: string } {
  if (!c) {
    if (on === "solid") return { bg: C.ink, fg: "#fff" }
    if (on === "dark") return { bg: "rgba(255,255,255,0.12)", fg: "#d6dae0" }
    return { bg: "#fff", fg: C.text, shadow: "0px 1px 5px rgba(28,31,36,0.10)" }
  }
  if (on === "solid") return { bg: c, fg: textOn(c) }
  if (on === "dark") return { bg: tint(c, 0.3), fg: readable(lighten(c, 0.55), DARK_BG) }
  return { bg: tint(c, 0.16), fg: readable(shade(c, 0.3), LIGHT_BG) }
}

/** a #tag written inside the text; neutral = the text's own ink */
export const inlineTagColor = (c: string | undefined, dark?: boolean) =>
  !c ? (dark ? "#fff" : C.text) : dark ? readable(lighten(c, 0.4), DARK_BG) : readable(shade(c, 0.18), LIGHT_BG)

/** the colour dot (cards, filter menu, chips); neutral = grey. Kept visible against its surface (≥ 1.8:1) */
export const dotColor = (c: string | undefined, dark?: boolean) =>
  !c ? (dark ? "rgba(255,255,255,0.5)" : "#9aa0aa") : dark ? readable(lighten(c, 0.25), DARK_BG, 1.8) : readable(c, LIGHT_BG, 1.8)

/** a tag's name as a title (tag cards, board); neutral = ink (white on dark) */
export const titleColor = (c: string | undefined, dark?: boolean) =>
  !c ? (dark ? "#fff" : C.text) : dark ? readable(lighten(c, 0.45), DARK_BG) : readable(shade(c, 0.22), LIGHT_BG)
