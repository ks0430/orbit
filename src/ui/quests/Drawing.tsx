/** The map's two big pictures, as the apps draw them (EV0-154): the quests (lib/questDraw), and the soft colours of the areas.
 *  The web paints the same on canvases (Drawing.web.tsx).
 *  Here every shape is a view of its own and the phone's processor draws the whole picture on the thread that also follows
 *  the finger. So a picture is not thrown away for the next one but changed, its icon set stays, and one that is made while
 *  the map moves (`rough`) has half as many px each way: a quarter of the work. */
import { memo, useMemo } from "react"
import { View } from "react-native"
import Svg, { Circle, Defs, Ellipse, G, RadialGradient, Stop, Use } from "react-native-svg"
import type { Cloud, Drawn } from "../../lib/questDraw"
import type { AreaColor } from "../../lib/quests"
import { useSvgId } from "../Icon"
import { Gradients, gradientsOf, iconName, IconShapes, later, Strokes } from "./Art"
import type { QuestIcon } from "./drawings"
import type { QuestLook } from "./look"

export const Drawing = memo(function Drawing({ d, look, icons, rough }: { d: Drawn; look: QuestLook; /** the names of the book's icons */ icons: string; rough?: boolean; /** the web: it was seen, and waits for the next one */ gone?: boolean }) {
  const pre = useSvgId("qd"), grey = later(look), k = rough ? 2 : 1
  const used = useMemo(() => icons.split(" ").filter(Boolean) as QuestIcon[], [icons])
  // the icon set is made once for every drawing of this look
  const defs = useMemo(() => (
    <Defs>
      <Gradients pre={pre} names={gradientsOf(used)} /><Gradients pre={`${pre}g`} names={gradientsOf(used)} grey={grey} />
      {(Object.keys(look.area) as AreaColor[]).map((c) => <RadialGradient key={c} id={`${pre}L${c}`}><Stop offset="0" stopColor={look.area[c]} stopOpacity={look.glowK} /><Stop offset="1" stopColor={look.area[c]} stopOpacity={0} /></RadialGradient>)}
      {used.map((i) => <G key={i} id={`${pre}-${i}`}><IconShapes icon={i} pre={pre} /></G>)}
      {used.map((i) => <G key={i} id={`${pre}g-${i}`}><IconShapes icon={i} pre={`${pre}g`} grey={grey} /></G>)}
    </Defs>
  ), [pre, used, look]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ position: "absolute", left: 0, top: 0, transformOrigin: "left top", transform: [{ scale: k }] }}>
      <Svg width={d.w / k} height={d.h / k} viewBox={`0 0 ${d.w} ${d.h}`}>
        {defs}
        {d.glows.map((g) => [1.9, 1.6].map((m) => <Circle key={g.key + m} cx={g.x} cy={g.y} r={g.r * m} fill={`url(#${pre}L${g.color})`} />))}
        <Strokes list={d.under} />
        {d.icons.map((p, i) => <Use key={i} href={`#${pre}${p.off ? "g" : ""}-${iconName(p.icon)}`} transform={`translate(${p.x} ${p.y}) scale(${p.k})`} />)}
        <Strokes list={d.over} />
      </Svg>
    </View>
  )
})

export function CloudPicture({ w, h, list, look }: { w: number; h: number; list: Cloud[]; look: QuestLook }) {
  const pre = useSvgId("qc")
  return (
    <Svg width={w} height={h}>
      <Defs>{(Object.keys(look.cloud) as AreaColor[]).map((n) => <RadialGradient key={n} id={pre + n}><Stop offset="0" stopColor={look.cloud[n]} stopOpacity={look.cloudK[0]} /><Stop offset="0.5" stopColor={look.cloud[n]} stopOpacity={look.cloudK[1]} /><Stop offset="1" stopColor={look.cloud[n]} stopOpacity={0} /></RadialGradient>)}</Defs>
      {list.map((l, i) => <Ellipse key={i} cx={l.x} cy={l.y} rx={l.rx} ry={l.ry} fill={`url(#${pre}${l.color})`} />)}
    </Svg>
  )
}
