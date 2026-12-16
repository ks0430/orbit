/** tag colours in the UI. A tag is quiet grey "#tag" text until the user picks a colour; a picked colour (a palette one
 *  or any custom #RRGGBB) is pushed until it reads well on the surface it sits on (see lib/themes: tagOn). */
import { useCallback } from "react"
import { contrast, lighten, shade } from "../lib/colour"
import { tagColor } from "../lib/notes"
import { useStore } from "../lib/store"
import { tagOn, type Tone } from "../lib/themes"

/** tag → its picked colour, or undefined (neutral) */
export function useTagColor() {
  const tags = useStore().tags
  return useCallback((tag: string) => tagColor(tag, tags), [tags])
}

/** "#tag" in running text: grey, or the picked colour */
export const tagText = (c: string | undefined, on: Tone) => tagOn(c, on)
/** a tag's name as a heading or a chosen word: ink, or the picked colour */
export const tagTitle = (c: string | undefined, on: Tone) => (c ? tagOn(c, on) : on.ink)
/** a small dot of the picked colour, kept visible against its surface (≥ 1.8:1) */
export function dotColor(c: string, on: Tone) {
  let out = c
  for (let f = 0; f <= 1 && contrast(out, on.bg) < 1.8; f += 0.05) out = on.dark ? lighten(c, f) : shade(c, f)
  return out
}
