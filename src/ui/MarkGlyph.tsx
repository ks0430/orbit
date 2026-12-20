/** a day mark's icon (lib/marks): one of the thin line icons (look A, a 24 grid, round ends), or an emoji drawn as text */
import { Text, View } from "react-native"
import Svg, { Circle, Path, Rect } from "react-native-svg"
import { isLineIcon, type MarkIcon } from "../lib/marks"

type Shape = string | { c: [number, number, number] } | { r: [number, number, number, number, number] }
const SHAPES: Record<MarkIcon, Shape[]> = {
  tree: ["M12 3l4 5h-2.2l3.7 4.6h-2.3L19 17H5l3.8-4.4H6.5L10.2 8H8z", "M12 17v4"],
  gift: [{ r: [4, 9, 16, 4, 1] }, "M5.5 13v7h13v-7M12 9v11M12 9C10.5 5 6.5 5.5 7.5 8c.6 1.3 2.5 1 4.5 1zm0 0c1.5-4 5.5-3.5 4.5-1-.6 1.3-2.5 1-4.5 1z"],
  cake: ["M4.5 20h15v-7.5a1.5 1.5 0 00-1.5-1.5H6a1.5 1.5 0 00-1.5 1.5zM4.5 15.5c1.3 0 1.3 1 2.5 1s1.2-1 2.5-1 1.2 1 2.5 1 1.2-1 2.5-1 1.2 1 2.5 1 1.2-1 2.5-1M12 11V7.5M12 4.8v.01"],
  plane: ["M20.5 3.5L3.5 10.5l6 2.5 2.5 6zM9.5 13l11-9.5"],
  sun: [{ c: [12, 12, 3.8] }, "M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M6 18l1.4-1.4M16.6 7.4L18 6"],
  heart: ["M12 19.5s-7-4.3-7-9.3A3.9 3.9 0 0112 7.8a3.9 3.9 0 017 2.4c0 5-7 9.3-7 9.3z"],
  sparkle: ["M11 4l1.8 5.2 5.2 1.8-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8zM18.5 15.5v4M16.5 17.5h4"],
  medical: ["M9.5 4.5h5v5h5v5h-5v5h-5v-5h-5v-5h5z"],
  work: [{ r: [4, 8, 16, 11, 2] }, "M9 8V6a1 1 0 011-1h4a1 1 0 011 1v2M4 13h16"],
  gym: ["M3.5 12h17M6.5 8v8M17.5 8v8M4 10v4M20 10v4"],
  home: ["M4.5 11L12 4.5l7.5 6.5M6.5 9.8v9.7h11V9.8"],
  car: ["M5 16.5v-4l2-5h10l2 5v4zM5 12.5h14M7.5 16.5v2M16.5 16.5v2M8 14.5h.01M16 14.5h.01"],
  book: ["M5 5.5c2.5-1 5-1 7 .5 2-1.5 4.5-1.5 7-.5v13c-2.5-1-5-1-7 .5-2-1.5-4.5-1.5-7-.5zM12 6v13"],
  music: ["M9 17.5V6l10-2v11.5", { c: [6.8, 17.5, 2.2] }, { c: [16.8, 15.5, 2.2] }],
  cup: ["M5 9h11v5a5 5 0 01-5 5h-1a5 5 0 01-5-5zM16 10.5h1.5a2.5 2.5 0 010 5H16M8 4v2M11.5 4v2"],
  money: ["M12 4v16M16 7.5c-1-1-2.3-1.5-4-1.5-2.3 0-4 1.1-4 3s1.7 2.6 4 3 4 1.1 4 3-1.7 3-4 3c-1.7 0-3.2-.6-4.2-1.7"],
  flag: ["M6 21V4M6 5h11l-2 3.5 2 3.5H6"],
  moon: ["M19 14.5A7.5 7.5 0 019.5 5a7.5 7.5 0 109.5 9.5z"],
  pin: ["M12 21s-6.5-6-6.5-11a6.5 6.5 0 0113 0c0 5-6.5 11-6.5 11z", { c: [12, 10, 2.3] }],
  smile: [{ c: [12, 12, 8.2] }, "M8.5 14c1 1.5 2.2 2 3.5 2s2.5-.5 3.5-2M9 10h.01M15 10h.01"],
  sad: [{ c: [12, 12, 8.2] }, "M8.5 16c1-1.5 2.2-2 3.5-2s2.5.5 3.5 2M9 10h.01M15 10h.01"],
}

/** `size` = the icon's box; an emoji is drawn a little smaller so it sits like the line icons. `faded` = a crossed-off
 *  day: a line icon turns the colour given, an emoji goes pale */
export function MarkGlyph({ icon, size, color, sw = 1.6, faded }: { icon: string; size: number; color: string; sw?: number; faded?: boolean }) {
  if (!isLineIcon(icon)) return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center", opacity: faded ? 0.45 : 1 }}>
      <Text allowFontScaling={false} style={{ fontSize: size * 0.82, lineHeight: size, textAlign: "center", color }}>{icon}</Text>
    </View>
  )
  const line = { stroke: color, strokeWidth: sw, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {SHAPES[icon].map((s, i) => typeof s === "string" ? <Path key={i} d={s} {...line} />
        : "c" in s ? <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} {...line} />
        : <Rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={s.r[4]} {...line} />)}
    </Svg>
  )
}
