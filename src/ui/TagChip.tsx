/** "#work" as a small soft pill: a tint of the ink, or of the colour picked for the tag (see lib/themes: chipOn) */
import type { ReactNode } from "react"
import { Text, View } from "react-native"
import { chipOn, type Tone } from "../lib/themes"
import { useTagColor } from "./tagColor"
import { cjk } from "./theme"

export function TagChip({ tag, on, size = 12.5, solid, dim, colour, maxWidth, selectable, children }: {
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
  /** after the name, e.g. a small × */
  children?: (text: string) => ReactNode
}) {
  const picked = useTagColor()(tag)
  const { fill, text } = chipOn(colour ?? picked, on, solid)
  const height = Math.round(size * 1.6)
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, maxWidth: maxWidth ?? "100%", height, borderRadius: height / 2, paddingHorizontal: Math.round(size * 0.66), backgroundColor: fill, opacity: dim ? 0.6 : 1 }}>
      <Text numberOfLines={1} selectable={selectable} style={cjk(500, size, { color: text, lineHeight: height, flexShrink: 1 })}>#{tag}</Text>
      {children?.(text)}
    </View>
  )
}
