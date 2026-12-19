/** "#work" as a small soft pill: a tint of the ink, or of the colour picked for the tag (see lib/themes: chipOn) */
import type { ReactNode } from "react"
import { Text, View } from "react-native"
import { chipOn, mix, onFill, type Tone } from "../lib/themes"
import { SOLID } from "./hold"
import { dotColor, useTagColor } from "./tagColor"
import { useTheme } from "./ThemeProvider"
import { cjk } from "./theme"

export function TagChip({ tag, on, size = 12.5, solid, dim, colour, maxWidth, selectable, dot, children }: {
  tag: string
  /** the surface it sits on */
  on: Tone
  size?: number
  /** chosen: filled */
  solid?: boolean
  /** on a finished note */
  dim?: boolean
  /** a colour to preview instead of the saved one */
  colour?: string
  maxWidth?: number
  selectable?: boolean
  /** Classic, the filter: a white pill with the colour as a dot */
  dot?: boolean
  /** after the name, e.g. a small × */
  children?: (text: string) => ReactNode
}) {
  const picked = useTagColor()(tag)
  const { fill, text } = chipOn(colour ?? picked, on, solid)
  const height = Math.round(size * 1.6)
  const { classic } = useTheme()
  if (classic) { // a white pill with a soft shadow (on a solid white panel a grey one), the name alone
    const tint = onFill(classic, on) // on a box in the user's own colour: a tint of its ink, which shows on any colour
    // the filter's chips on a dark page: in the colour of the bar's own buttons (the boxes), with that box's ink;
    // off-white words on a smoky pill read too faint there
    const boxed = dot && on.dark && !solid && !tint ? classic.panel : null
    const plain = !boxed && !tint && !solid && !on.dark && (dot || (!picked && !colour)), grey = classic.flat && !dot, px = Math.max(11, size - 1.5)
    const smoky = !boxed && !tint && on.dark && !solid && !picked && !colour
    const ink = boxed ? boxed.ink : plain ? "#1C1F24" : smoky ? "#D6DAE0" : text
    return (
      <View {...SOLID} style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, maxWidth: maxWidth ?? "100%", borderRadius: 14, paddingVertical: dot ? 5 : 3, paddingHorizontal: 10, backgroundColor: boxed ? boxed.bg : smoky ? "rgba(255,255,255,0.12)" : !plain ? fill : grey ? "#F0F1F3" : "#FFFFFF", opacity: dim ? 0.6 : 1, ...(plain && !grey ? { boxShadow: "0px 1px 5px rgba(28,31,36,0.10)" } : {}) }}>
        {dot && <View style={{ width: 7, height: 7, borderRadius: 4, marginRight: 6, backgroundColor: picked ? dotColor(picked, boxed ?? on) : boxed ? mix(boxed.ink, boxed.bg, 0.6) : mix(on.ink, on.bg, 0.6) }} />}
        <Text numberOfLines={1} selectable={selectable} style={cjk(500, px, { color: ink, lineHeight: Math.round(px * 1.45), flexShrink: 1 })}>{tag}</Text>
        {children?.(boxed ? boxed.ink : plain ? "#1C1F24" : text)}
      </View>
    )
  }
  return (
    <View {...SOLID} style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, maxWidth: maxWidth ?? "100%", height, borderRadius: height / 2, paddingHorizontal: Math.round(size * 0.66), backgroundColor: fill, opacity: dim ? 0.6 : 1 }}>
      <Text numberOfLines={1} selectable={selectable} style={cjk(500, size, { color: text, lineHeight: height, flexShrink: 1 })}>#{tag}</Text>
      {children?.(text)}
    </View>
  )
}
