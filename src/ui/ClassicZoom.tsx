/** Classic's Week (today first, a ball per session on each day's 0–24 h line) and Month (a ball per day, bigger = more notes) */
import { Pressable, Text, View } from "react-native"
import Animated, { FadeIn } from "react-native-reanimated"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { arcLine, countsByDay, dayKey, hhmm, hourOf, monthGrid, monthRange, notesInRange, type Note, type Session } from "../lib/notes"
import { mix } from "../lib/themes"
import { Panel } from "./Glass"
import { Orb } from "./Orb"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

/** a dark ball (white on smoky glass); today's is an outlined white one */
function Ball({ r, today }: { r: number; today: boolean }) {
  const { panel } = useTheme().classic!
  if (!today) return <Orb dark={!panel.dark} size={r} />
  return <View style={{ width: r, height: r, borderRadius: r / 2, backgroundColor: panel.dark ? "#3A3F48" : "#FFFFFF", boxShadow: `0px 0px 0px 1px ${panel.ring}` }} />
}

export function ClassicWeek({ days, today, onDot, onDay }: { days: { day: number; sessions: Session[] }[]; today: number; onDot: (day: number, session: Session) => void; onDay: (day: number) => void }) {
  const { t, lang } = useT()
  const { panel } = useTheme().classic!
  const letters = dates.letters(lang), font = lang === "zh" ? cjk : inter
  return (
    <Panel style={{ paddingVertical: 14, paddingHorizontal: 22 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingLeft: 44 }}>
        {t.hours.map((l) => <Text key={l} style={font(500, 11, { color: panel.sub })}>{l}</Text>)}
      </View>
      {days.map((d) => {
        const dt = new Date(d.day), isToday = dayKey(d.day) === dayKey(today)
        return (
          <View key={d.day} style={{ flexDirection: "row", alignItems: "center", gap: 14, height: 52 }}>
            <Pressable onPress={() => onDay(d.day)} accessibilityRole="button" hitSlop={6} style={[{ width: 30 }, NO_RING]} accessibilityLabel={t.openDay(`${dates.weekday(lang, d.day)} ${dates.dayMonth(lang, d.day)}`)}>
              <Text style={font(500, 10, { color: panel.sub })}>{letters[dt.getDay()]}</Text>
              <Text style={inter(300, 18, { color: panel.ink })}>{String(dt.getDate()).padStart(2, "0")}</Text>
            </Pressable>
            <View style={{ flex: 1, height: 30 }}>
              <View style={{ position: "absolute", left: 0, right: 0, top: 15, height: 1, backgroundColor: panel.hair }} />
              {d.sessions.map((s, i) => {
                const r = Math.max(7, Math.min(24, 6 + Math.sqrt(s.notes.length) * 3))
                return (
                  <Animated.View key={s.id} entering={FadeIn.delay(i * 40)} style={{ position: "absolute", left: `${(hourOf(s.start) / 24) * 100}%`, top: 15 - r / 2, marginLeft: -r / 2 }}>
                    <Pressable onPress={() => onDot(d.day, s)} accessibilityRole="button" hitSlop={8} style={NO_RING} accessibilityLabel={t.notesAt(s.notes.length, hhmm(s.start))}><Ball r={r} today={isToday} /></Pressable>
                  </Animated.View>
                )
              })}
            </View>
          </View>
        )
      })}
    </Panel>
  )
}

export function ClassicMonth({ notes, month, today, onDay }: { notes: Note[]; month: number; today: number; onDay: (day: number) => void }) {
  const { t, lang } = useT()
  const { panel } = useTheme().classic!
  const counts = countsByDay(notes), inMonth = notesInRange(notes, ...monthRange(month))
  const L = dates.letters(lang), font = lang === "zh" ? cjk : inter
  return (
    <View>
      <Panel style={{ paddingVertical: 16, paddingHorizontal: 14 }}>
        <View style={{ flexDirection: "row" }}>
          {[...L.slice(1), L[0]].map((x, i) => <Text key={i} style={font(500, 10, { color: panel.sub, flex: 1, textAlign: "center", paddingBottom: 6 })}>{x}</Text>)}
        </View>
        {monthGrid(month).map((row, ri) => (
          <View key={ri} style={{ flexDirection: "row" }}>
            {row.map((d, ci) => {
              if (d == null) return <View key={ci} style={{ flex: 1, height: 44 }} />
              const n = counts.get(dayKey(d)) ?? 0, isToday = dayKey(d) === dayKey(today), future = d > today && !isToday
              const r = n ? Math.min(32, 12 + Math.sqrt(n) * 2.4) : 22
              // the number stands on the ball, or (a small ball) partly beside it: only a big one takes the panel's colour
              return (
                <Pressable key={ci} onPress={() => onDay(d)} disabled={future} accessibilityRole="button" accessibilityLabel={t.dayNotes(new Date(d).getDate(), n)}
                  style={({ pressed }) => [{ flex: 1, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  {(n > 0 || isToday) && <View style={{ position: "absolute" }}><Ball r={Math.max(r, 20)} today={isToday} /></View>}
                  <Text style={inter(n ? 500 : 300, 12, { color: n && !isToday ? panel.bg : future ? mix(panel.sub, panel.bg, 0.5) : isToday ? panel.ink : panel.sub })}>{new Date(d).getDate()}</Text>
                </Pressable>
              )
            })}
          </View>
        ))}
      </Panel>
      <Panel radius={24} style={{ paddingVertical: 16, paddingHorizontal: 20, marginTop: 22 }}>
        <Text style={inter(200, 30, { color: panel.ink })}>{inMonth.length} <Text style={font(300, 12, { color: panel.sub })}>{t.thoughtsUnit}</Text></Text>
        <Text numberOfLines={2} style={cjk(300, 13, { color: panel.ink, marginTop: 4 })}>{arcLine(inMonth, lang) || t.nothingThisMonth}</Text>
      </Panel>
    </View>
  )
}
