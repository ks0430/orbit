import type { ReactNode } from "react"
import { Pressable } from "react-native"
import { mix } from "../lib/themes"
import { Icon } from "./Icon"
import { tip } from "./NoteTray"
import { useTheme } from "./ThemeProvider"
import { NO_RING } from "./theme"

export type Steps = { back: () => void; next: () => void; /** nothing after today */ last: boolean; labels: [string, string] }
/** ‹ and › beside a date: thin, no circle. `box` = the touch target of each, with the arrow placed inside it by `pad` (the
 *  space outside the two, and half the space between them); in a narrow bar they give way down to 28px */
export function Arrows({ steps, size, box, color, children, pad, sw = 1.7 }: { steps: Steps; size: number; box: { h: number }; color: string; children?: ReactNode; pad: [number, number]; sw?: number }) {
  const t = useTheme()
  const off = mix(t.ink, t.bg, 0.77)
  const one = (next: boolean) => {
    const no = next && steps.last
    return (
      <Pressable onPress={next ? steps.next : steps.back} disabled={no} accessibilityRole="button" accessibilityLabel={steps.labels[next ? 1 : 0]} aria-disabled={no} {...tip(steps.labels[next ? 1 : 0])}
        style={({ pressed }) => [{ width: size + pad[0] + pad[1], minWidth: 28, flexShrink: 1, height: box.h, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.45 : 1 }, pad[0] !== pad[1] && { alignItems: next ? "flex-start" as const : "flex-end" as const, [next ? "paddingLeft" : "paddingRight"]: pad[1] }, NO_RING]}>
        <Icon name={next ? "chev" : "left"} size={size} sw={sw} color={no ? off : color} />
      </Pressable>
    )
  }
  return <>{one(false)}{children}{one(true)}</>
}
