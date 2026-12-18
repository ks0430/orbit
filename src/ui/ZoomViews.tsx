/** Timeline · Week (each day 0–24 h, a dot per session, bigger = more notes) and Month (a moon per day, fuller = more notes) */
import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import Animated, { FadeIn } from "react-native-reanimated"
import Svg, { Circle, Defs, Line } from "react-native-svg"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { dayPhase } from "../lib/moon"
import { arcLine, countsByDay, dayKey, hourOf, monthGrid, monthMood, notesInRange, shownAt, type Note, type Session } from "../lib/notes"
import { ClassicMonth, ClassicWeek } from "./ClassicZoom"
import { useDims } from "./compact"
import { Surface } from "./Glass"
import { AccentGradient, Phase, useSvgId } from "./Icon"
import { tagTitle, useTagColor } from "./tagColor"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING, small } from "./theme"

const dotR = (n: number) => Math.min(14, 2 + 2.6 * Math.sqrt(n))

/** today's latest session carries the page's one accent */
function Dot({ r, accent }: { r: number; accent: boolean }) {
  const t = useTheme()
  const id = useSvgId("wk")
  return (
    <Svg width={2 * r} height={2 * r}>
      {accent && <Defs><AccentGradient id={id} /></Defs>}
      <Circle cx={r} cy={r} r={r} fill={accent ? `url(#${id})` : t.ink} />
    </Svg>
  )
}

export function WeekView(p: WeekProps) {
  return useTheme().classic ? <ClassicWeek {...p} /> : <PlainWeek {...p} />
}
type WeekProps = {
  days: { day: number; sessions: Session[] }[]
  today: number
  onDot: (day: number, session: Session) => void
  onDay: (day: number) => void
}
function PlainWeek({ days, today, onDot, onDay }: WeekProps) {
  const { t, lang } = useT()
  const th = useTheme()
  const { short } = useDims()
  const WD = dates.letters(lang)
  const rows = [...days].reverse() // oldest first, today last
  return (
    <Surface>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginLeft: 52, marginBottom: 2 }}>
        {t.hours.map((l) => <Text key={l} style={small(th.sub, { fontSize: 11.5 })}>{l}</Text>)}
      </View>
      {rows.map((d) => {
        const isToday = dayKey(d.day) === dayKey(today)
        const dt = new Date(d.day)
        const c = isToday ? th.ink : th.sub, w = isToday ? 600 : 400
        return (
          <View key={d.day} style={{ flexDirection: "row", alignItems: "center", gap: 20, height: short ? 49 : 53 }}>
            <Pressable onPress={() => onDay(d.day)} accessibilityRole="button" style={[{ width: 32 }, NO_RING]} hitSlop={6} accessibilityLabel={t.openDay(`${dates.weekday(lang, d.day)} ${dates.dayMonth(lang, d.day)}`)}>
              <Text style={(lang === "zh" ? cjk : inter)(w, 11, { color: c, lineHeight: 14 })}>{WD[dt.getDay()]}</Text>
              <Text style={inter(w, 17, { color: c, lineHeight: 21 })}>{dt.getDate()}</Text>
            </Pressable>
            <View style={{ flex: 1, height: 30 }}>
              <View style={{ position: "absolute", left: 0, right: 0, top: 14.5, height: 1 }}><Svg width="100%" height={1}><Line x1="0" x2="100%" y1="0.5" y2="0.5" stroke={th.hair} strokeWidth={1} /></Svg></View>
              {d.sessions.map((s, i) => {
                const r = dotR(s.notes.length)
                return (
                  <Animated.View key={s.id} entering={FadeIn.delay(i * 40)} style={{ position: "absolute", left: `${(hourOf(s.start) / 24) * 100}%`, top: 15 - r, marginLeft: -r }}>
                    <Pressable onPress={() => onDot(d.day, s)} accessibilityRole="button" hitSlop={8} style={NO_RING} accessibilityLabel={t.notesAt(s.notes.length, new Date(s.start).toTimeString().slice(0, 5))}>
                      <Dot r={r} accent={isToday && i === d.sessions.length - 1} />
                    </Pressable>
                  </Animated.View>
                )
              })}
            </View>
          </View>
        )
      })}
    </Surface>
  )
}

type MonthProps = { notes: Note[]; month: number; today: number; onDay: (day: number) => void }
export function MonthView(p: MonthProps) {
  return useTheme().classic ? <ClassicMonth {...p} /> : <PlainMonth {...p} />
}
function PlainMonth({ notes, month, today, onDay }: MonthProps) {
  const { t, lang } = useT()
  const th = useTheme()
  const { short, phone } = useDims()
  const color = useTagColor()
  const [w, setW] = useState(0)
  const counts = countsByDay(notes)
  const todayKey = dayKey(today)
  const L = dates.letters(lang)
  const d0 = new Date(month)
  const inMonth = notesInRange(notes, new Date(d0.getFullYear(), d0.getMonth(), 1).getTime(), new Date(d0.getFullYear(), d0.getMonth() + 1, 1).getTime())
  const max = Math.max(0, ...inMonth.map((n) => counts.get(dayKey(shownAt(n))) ?? 0))
  const mood = monthMood(inMonth)
  const [a, and, end] = t.mood(mood.weekend)
  const rowH = short ? 52 : 59
  // a little bigger where the columns are wide (the mockup: 11 at 41.6px columns)
  const r = w / 7 > 60 ? 13 : 11
  const font = lang === "zh" ? cjk : inter
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={phone ? null : { maxWidth: 520 }}>
      <Surface style={{ marginHorizontal: th.surface === "glass" ? -12 : -6 }}>
        <View style={{ flexDirection: "row", marginBottom: 12 }}>
          {[...L.slice(1), L[0]].map((x, i) => <Text key={i} style={font(400, 12, { color: th.sub, flex: 1, textAlign: "center" })}>{x}</Text>)}
        </View>
        {monthGrid(month).map((row, ri) => (
          <View key={ri} style={{ flexDirection: "row" }}>
            {row.map((d, ci) => {
              if (d == null) return <View key={ci} style={{ flex: 1, height: rowH }} />
              const n = counts.get(dayKey(d)) ?? 0
              const isToday = dayKey(d) === todayKey
              const future = d > today && !isToday
              return (
                <Pressable key={ci} onPress={() => onDay(d)} disabled={future} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, height: rowH, alignItems: "center", opacity: pressed ? 0.5 : future ? 0.42 : 1 }, NO_RING]} accessibilityLabel={t.dayNotes(new Date(d).getDate(), n)}>
                  <Phase r={r} f={dayPhase(n, max)} ring={future ? th.hair : th.ring} />
                  <Text style={inter(isToday ? 600 : 400, 12, { color: isToday ? th.ink : th.sub, marginTop: 4, lineHeight: 15 })}>{new Date(d).getDate()}</Text>
                </Pressable>
              )
            })}
          </View>
        ))}
      </Surface>
      <Text style={cjk(400, 15, { color: th.sub, lineHeight: 22.5, marginTop: short ? 10 : 22 })}>
        {mood.tags.length ? (
          <>
            {a}
            {mood.tags.map((x, i) => <Text key={x}>{i ? and : ""}<Text style={cjk(600, 15, { color: tagTitle(color(x), th) })}>{x}</Text></Text>)}
            {end}
          </>
        ) : arcLine(inMonth, lang) || t.nothingThisMonth}
      </Text>
    </View>
  )
}
