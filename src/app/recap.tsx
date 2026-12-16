/** Recap: one big number, one wave (notes per day), the top 3 tags. Tap the wave to read a day. */
import * as Clipboard from "expo-clipboard"
import { Enter } from "../ui/Enter"
import { router } from "expo-router"
import { useMemo, useState } from "react"
import { Pressable, Text, View } from "react-native"
import Svg, { Circle, Line, Path } from "react-native-svg"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { lighten, useTagColor } from "../ui/tagColor"
import { addDays, dailySeries, monthRange, notesInRange, startOfDay, tagCounts, weekRange } from "../lib/notes"
import { useStore } from "../lib/store"
import { Glass } from "../ui/Glass"
import { Header, RoundButton, Segmented, TitleBlock } from "../ui/Header"
import { usePhone } from "../ui/compact"
import { Screen } from "../ui/Screen"
import { useToast } from "../ui/Toast"
import { C, cjk, inter, T } from "../ui/theme"


/** a smooth line through the points (Catmull-Rom as cubic Béziers), kept above the floor */
function wave(pts: [number, number][], floor: number) {
  if (pts.length < 2) return ""
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
    const c1y = Math.min(floor, p1[1] + (p2[1] - p0[1]) / 6), c2y = Math.min(floor, p2[1] - (p3[1] - p1[1]) / 6)
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${c1y} ${p2[0] - (p3[0] - p1[0]) / 6},${c2y} ${p2[0]},${p2[1]}`
  }
  return d
}

export default function Recap() {
  const s = useStore()
  const toast = useToast()
  const { t: tr, lang, font } = useT()
  const WD = dates.letters(lang)
  const [scope, setScope] = useState<"week" | "month">("week")
  const [w, setW] = useState(0)
  const [pick, setPick] = useState<number | null>(null)
  const today = startOfDay(Date.now())
  const [from, to] = scope === "week" ? weekRange(today) : monthRange(today)
  const notes = useMemo(() => notesInRange(s.notes, from, to), [s.notes, from, to])
  const series = useMemo(() => dailySeries(s.notes, from, Math.min(to, addDays(today, 1))), [s.notes, from, to, today])
  const top = tagCounts(notes).slice(0, 3)
  const colorOf = useTagColor()
  const label = scope === "week" ? dates.range(lang, from, today) : dates.monthYear(lang, today)

  const compact = usePhone()
  const H = compact ? 176 : 210, PADT = compact ? 18 : 24, PADB = 44
  const max = Math.max(1, ...series.map((p) => p.count))
  const xs = (i: number) => (series.length > 1 ? (i / (series.length - 1)) * w : w / 2)
  const ys = (c: number) => PADT + (1 - c / max) * (H - PADT - PADB)
  const pts = series.map((p, i) => [xs(i), ys(p.count)] as [number, number])
  const peak = series.reduce((b, p, i) => (p.count > series[b].count ? i : b), 0)
  const sel = pick ?? peak
  const selDay = series[sel] ? new Date(series[sel].day) : null

  const copy = () => {
    const text = tr.recapText(label, notes.length, top.map((t) => tr.tagCount(t.tag, t.count)))
    Clipboard.setStringAsync(text)
    toast(tr.recapCopied)
  }

  return (
    <Screen orbs={[{ right: -110, top: 170, size: 260 }, { dark: true, left: -110, top: 560, size: 220 }]}>
      <Header section="recap" title={tr.thoughts(notes.length)} right={<RoundButton icon="square" label={tr.copyRecap} onPress={copy} />} />
      <TitleBlock small={label} big={tr.thoughts(notes.length)} />
      {/* phones: Week / Month + the period sit just under the bar */}
      <View style={{ paddingHorizontal: compact ? 14 : 22, marginTop: compact ? 12 : 8, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Segmented value={scope} onChange={(k) => { setScope(k); setPick(null) }} items={[{ key: "week", label: tr.scopes.week }, { key: "month", label: tr.scopes.month }]} />
        {compact && <Text numberOfLines={1} style={[T.small, lang === "zh" && cjk(300, 13, { color: C.sub }), { flex: 1 }]}>{label}</Text>}
      </View>
      <View style={{ paddingHorizontal: compact ? 14 : 18, marginTop: compact ? 14 : 26 }}>
        <Glass radius={30} style={{ height: H, overflow: "hidden" }}>
          <View style={{ flex: 1 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
            {w > 0 && (
              <Pressable style={{ flex: 1 }} accessibilityLabel={tr.notesPerDay}
                onPress={(e) => setPick(Math.max(0, Math.min(series.length - 1, Math.round((e.nativeEvent.locationX / w) * (series.length - 1)))))}>
                <Svg width={w} height={H}>
                  <Path d={wave(pts, H - PADB)} stroke={C.ink} strokeWidth={2} fill="none" strokeLinecap="round" />
                  {series[sel] && (
                    <>
                      <Line x1={xs(sel)} x2={xs(sel)} y1={ys(series[sel].count)} y2={H - PADB + 6} stroke={C.ink} strokeOpacity={0.45} strokeWidth={1} strokeDasharray="3 3" />
                      <Circle cx={xs(sel)} cy={ys(series[sel].count)} r={5} fill={C.ink} stroke="rgba(250,251,253,0.9)" strokeWidth={2} />
                    </>
                  )}
                </Svg>
                <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 14, height: 16 }}>
                  {series.map((p, i) => {
                    const d = new Date(p.day)
                    const isSel = i === sel
                    const show = scope === "week" || isSel || d.getDate() === 1 || d.getDate() % 7 === 0
                    if (!show) return null
                    const text = isSel ? `${scope === "week" ? WD[d.getDay()] : d.getDate()} · ${p.count}` : scope === "week" ? WD[d.getDay()] : String(d.getDate())
                    return (
                      <Text key={p.day} style={[T.time, lang === "zh" && cjk(500, 11), { position: "absolute", left: Math.max(4, Math.min(w - 44, xs(i) - 22)), width: 44, textAlign: "center", color: isSel ? C.text : C.sub, fontWeight: isSel ? "700" : "500" }]}>
                        {text}
                      </Text>
                    )
                  })}
                </View>
              </Pressable>
            )}
          </View>
        </Glass>
        {selDay && pick != null && (
          <Text style={[T.time, lang === "zh" && cjk(500, 11, { color: C.sub }), { marginTop: 8, marginLeft: 8 }]}>{`${dates.dayMonth(lang, selDay.getTime())}${lang === "zh" ? "：" : ": "}${tr.thoughts(series[sel].count)}`}</Text>
        )}
        <View style={{ marginTop: pick != null ? (compact ? 12 : 18) : compact ? 20 : 38, gap: compact ? 8 : 10 }}>
          {top.length === 0 && <Text style={cjk(300, 14, { color: C.sub, marginLeft: 6 })}>{tr.noTagsIn(scope)}</Text>}
          {top.map((t, i) => (
            <Enter key={t.tag} delay={i * 50} dy={10} duration={240}>
              <Pressable onPress={() => router.push({ pathname: "/review/[tag]", params: { tag: t.tag } })}>
                <Glass dark={i === 0} radius={22} style={{ height: compact ? 50 : 58, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
                    <View style={{ width: 9, height: 9, borderRadius: 5, marginRight: 10, backgroundColor: i === 0 ? lighten(colorOf(t.tag), 0.25) : colorOf(t.tag) }} />
                    <Text numberOfLines={1} style={cjk(500, 15, { color: i === 0 ? "#fff" : C.text, flexShrink: 1 })}>{t.tag}</Text>
                  </View>
                  <Text style={inter(200, 26, { color: i === 0 ? "#fff" : C.text })}>{t.count}</Text>
                </Glass>
              </Pressable>
            </Enter>
          ))}
        </View>
      </View>
    </Screen>
  )
}
