/** The quest book's drawings (EV0-149): an icon from the set, a quest's face as the map draws it, and the book's medal. An
 *  icon of a "later" quest is grey, mixed with what it lies on: no filter, which every quest would pay for. */
import { memo, useMemo } from "react"
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg"
import { rgb, toHex } from "../../lib/colour"
import { faceOf, ICON_K, shapePath, type Stroke } from "../../lib/questDraw"
import type { Quest, State } from "../../lib/quests"
import { mix } from "../../lib/themes"
import { useSvgId } from "../Icon"
import { GRADIENTS, ICONS, type QuestIcon, type Shape } from "./drawings"
import { useQuestLook } from "./look"

export const iconName = (v: string | undefined, or: QuestIcon = "book"): QuestIcon => (v && v in ICONS ? (v as QuestIcon) : or)

/** how a colour looks without any, as the browsers' saturate(0) does it */
const lin = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }
const greys = new Map<string, string>()
export function greyed(c: string, on: string, k: number): string {
  const key = c + on + k
  let out = greys.get(key)
  if (!out) {
    const [r, g, b] = rgb(c), l = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b), v = 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)
    greys.set(key, (out = mix(on, toHex([v, v, v]), k)))
  }
  return out
}
export type Grey = { on: string; k: number }

/** the gradients the icons use, under `pre`; `grey` = as they are on a "later" quest */
export function Gradients({ pre, names, grey }: { pre: string; names: string[]; grey?: Grey }) {
  return <>{names.map((n) => {
    const g = GRADIENTS[n], stops = g.stops.map(([o, c]) => <Stop key={o} offset={o} stopColor={grey ? greyed(c, grey.on, grey.k) : c} />)
    return g.r ? <RadialGradient key={n} id={pre + n} cx="0.38" cy="0.28" r="0.85" fx="0.38" fy="0.28">{stops}</RadialGradient>
      : <LinearGradient key={n} id={pre + n} x1="0" y1="0" x2={g.flat ? "1" : "0"} y2={g.flat ? "0" : "1"}>{stops}</LinearGradient>
  })}</>
}
export const gradientsOf = (icons: readonly QuestIcon[]) => [...new Set(icons.flatMap((i) => (ICONS[i] as Shape[]).flatMap((s) => [s.f, s.s])).filter((c): c is string => c?.[0] === "@").map((c) => c.slice(1)))]
/** an icon's shapes, in its box of 100 */
export function IconShapes({ icon, pre, grey }: { icon: QuestIcon; pre: string; grey?: Grey }) {
  const c = (v?: string) => (!v ? "none" : v[0] === "@" ? `url(#${pre}${v.slice(1)})` : grey ? greyed(v, grey.on, grey.k) : v)
  return <>{(ICONS[icon] as Shape[]).map((s, i) => <Path key={i} d={s.d} fill={c(s.f)} fillOpacity={s.fo != null ? s.fo * (grey?.k ?? 1) : undefined} stroke={s.s ? c(s.s) : undefined} strokeOpacity={s.so != null ? s.so * (grey?.k ?? 1) : undefined} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" {...(s.t ? { transform: s.t } : null)} />)}</>
}
export const Strokes = ({ list }: { list: Stroke[] }) => <>{list.map((s) => (
  <Path key={s.key} d={s.d} fill={s.fill ?? "none"} stroke={s.stroke} strokeWidth={s.w} strokeOpacity={s.o} strokeDasharray={s.dash} strokeLinecap={s.cap ? "round" : "butt"} strokeLinejoin="round" />
))}</>

/** one quest's picture, by itself */
export const QuestPicture = memo(function QuestPicture({ q, size, state = q.state, tick }: { q: Quest; size: number; state?: State; tick?: boolean }) {
  const look = useQuestLook(), pre = useSvgId("qp")
  const r = q.big ? 44 : 50, icon = iconName(q.icon), face = useMemo(() => faceOf(q, state, r, look, { tick }), [q, state, r, look, tick])
  return (
    <Svg width={size} height={size} viewBox="-60 -60 120 120" style={{ overflow: "visible" }}>
      <Defs><Gradients pre={pre} names={gradientsOf([icon])} grey={state ? undefined : later(look)} /></Defs>
      <Strokes list={face.under} />
      <G transform={`scale(${r * ICON_K})`}><IconShapes icon={icon} pre={pre} grey={state ? undefined : later(look)} /></G>
      <Strokes list={face.over} />
    </Svg>
  )
})
export const later = (look: { dark: boolean; plateOff: string }): Grey => ({ on: look.plateOff, k: look.dark ? 0.5 : 0.45 })

/** a step's picture: a ring in the quest's colour and its icon; done = a thin quiet ring (the green tick is drawn over it) */
export function StepPicture({ icon, done, color, size }: { icon?: string; done: boolean; color: string; size: number }) {
  const look = useQuestLook(), pre = useSvgId("qs"), name = iconName(icon, "pencil")
  return (
    <Svg width={size} height={size} viewBox="-60 -60 120 120" style={{ overflow: "visible" }}>
      <Defs><Gradients pre={pre} names={gradientsOf([name])} /></Defs>
      <Circle r={52} fill={look.plate} stroke={done ? (look.dark ? "#E9EAF2" : "#3A3E4E") : color} strokeWidth={done ? 2.6 : 5} />
      <G transform="scale(0.95)"><IconShapes icon={name} pre={pre} /></G>
    </Svg>
  )
}

const PLATES: Partial<Record<QuestIcon, [string, string]>> = { chart: ["#4E6BD8", "#1C2A6B"], peak: ["#8E6BE0", "#35206F"], wave: ["#2FA9A4", "#0D4A52"], cup: ["#C9743B", "#5A2618"], drop: ["#3B8FE0", "#123A78"], compass: ["#4DA868", "#15492F"], target: ["#D9566B", "#5E1630"], shield: ["#7C8AA8", "#2C3650"], pick: ["#6A5BD0", "#251B5E"], flag: ["#3FA7C9", "#123F5A"], scroll: ["#B98A4A", "#553516"] }
/** the book's medal: its icon on a gold gear */
export const Medal = memo(function Medal({ icon, size }: { icon: string; size: number }) {
  const pre = useSvgId("qm"), name = iconName(icon), plate = PLATES[name] ?? PLATES.chart!
  const id = (k: string): string => `url(#${pre}${k})`
  const stop = (list: [number, string, number?][]) => list.map(([o, c, a]) => <Stop key={o} offset={o} stopColor={c} stopOpacity={a} />)
  return (
    <Svg width={size} height={size} viewBox="-60 -60 120 120" style={{ overflow: "visible" }}>
      <Defs>
        <Gradients pre={pre} names={gradientsOf([name])} />
        <LinearGradient id={`${pre}rim`} x1="0" y1="0" x2="0" y2="1">{stop([[0, "#FFF3C4"], [0.28, "#F7C95A"], [0.6, "#C98522"], [1, "#7C4A10"]])}</LinearGradient>
        <LinearGradient id={`${pre}in`} x1="0" y1="0" x2="0" y2="1">{stop([[0, "#8A5515"], [0.5, "#E0A236"], [1, "#FFE9A6"]])}</LinearGradient>
        <RadialGradient id={`${pre}plate`} cx="0.38" cy="0.28" r="0.85" fx="0.38" fy="0.28">{stop([[0, plate[0]], [1, plate[1]]])}</RadialGradient>
        <RadialGradient id={`${pre}glow`}>{stop([[0.6, "#FFC44D", 0.3], [1, "#FFC44D", 0]])}</RadialGradient>
      </Defs>
      <Circle r={74} fill={id("glow")} />
      <Path d={shapePath("gear", 50)} fill={id("rim")} stroke="#0B1020" strokeWidth={2} />
      <Circle r={42.5} fill={id("in")} />
      <Circle r={38.5} fill={id("plate")} stroke="#0B1020" strokeOpacity={0.7} strokeWidth={1.5} />
      <G transform="scale(0.73)"><IconShapes icon={name} pre={pre} /></G>
    </Svg>
  )
})
