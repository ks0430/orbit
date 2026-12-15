/** Timeline · Week (each day 0–24 h, a dot per session) and Month (calendar, dot size = notes that day) */
import { Pressable, Text, View } from "react-native"
import Animated, { FadeIn } from "react-native-reanimated"
import { arcLine, countsByDay, dayKey, hourOf, monthGrid, monthRange, notesInRange, type Note, type Session } from "../lib/notes"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { Orb } from "./Background"
import { Glass } from "./Glass"
import { C, cjk, inter, T } from "./theme"

const TODAY_DOT = { backgroundColor: "rgba(255,255,255,0.95)", boxShadow: "0px 0px 0px 1px rgba(28,31,36,0.35)" }

export function WeekView({ days, today, onDot, onDay }: {
  days: { day: number; sessions: Session[] }[]
  today: number
  onDot: (day: number, session: Session) => void
  onDay: (day: number) => void
}) {
  const { t, lang } = useT()
  const WD = dates.letters(lang)
  const lab = lang === "zh" ? [T.lab, cjk(500, 10, { letterSpacing: 0, color: C.sub })] : T.lab
  return (
    <Glass radius={30} style={{ paddingVertical: 14, paddingHorizontal: 22 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingLeft: 44 }}>
        {t.hours.map((l) => <Text key={l} style={lang === "zh" ? [T.time, cjk(500, 11, { color: C.sub })] : T.time}>{l}</Text>)}
      </View>
      {days.map((d) => {
        const isToday = dayKey(d.day) === dayKey(today)
        const dt = new Date(d.day)
        return (
          <View key={d.day} style={{ flexDirection: "row", alignItems: "center", gap: 14, height: 52 }}>
            <Pressable onPress={() => onDay(d.day)} style={{ width: 30 }} accessibilityLabel={t.openDay(`${dates.weekday(lang, d.day)} ${dates.dayMonth(lang, d.day)}`)}>
              <Text style={lab}>{WD[dt.getDay()]}</Text>
              <Text style={inter(300, 18, { color: C.text })}>{String(dt.getDate()).padStart(2, "0")}</Text>
            </Pressable>
            <View style={{ flex: 1, height: 30 }}>
              <View style={{ position: "absolute", left: 0, right: 0, top: 15, height: 1, backgroundColor: C.line }} />
              {d.sessions.map((s, i) => {
                const r = Math.max(7, Math.min(24, 6 + Math.sqrt(s.notes.length) * 3))
                return (
                  <Animated.View key={s.id} entering={FadeIn.delay(i * 40)}
                    style={{ position: "absolute", left: `${(hourOf(s.start) / 24) * 100}%`, top: 15 - r / 2, transform: [{ translateX: -r / 2 }] }}>
                    <Pressable onPress={() => onDot(d.day, s)} hitSlop={8} accessibilityLabel={t.notesAt(s.notes.length, new Date(s.start).toTimeString().slice(0, 5))}>
                      {isToday ? <View style={[{ width: r, height: r, borderRadius: r / 2 }, TODAY_DOT]} /> : <Orb dark size={r} />}
                    </Pressable>
                  </Animated.View>
                )
              })}
            </View>
          </View>
        )
      })}
    </Glass>
  )
}

export function MonthView({ notes, month, today, onDay }: { notes: Note[]; month: number; today: number; onDay: (day: number) => void }) {
  const counts = countsByDay(notes)
  const [from, to] = monthRange(month)
  const inMonth = notesInRange(notes, from, to)
  const todayKey = dayKey(today)
  const { t, lang, font } = useT()
  const L = dates.letters(lang)
  return (
    <View style={{ gap: 0 }}>
      <Glass radius={30} style={{ paddingVertical: 16, paddingHorizontal: 14 }}>
        <View style={{ flexDirection: "row" }}>
          {[...L.slice(1), L[0]].map((x, i) => <Text key={i} style={[T.lab, lang === "zh" && cjk(500, 10, { letterSpacing: 0, color: C.sub }), { flex: 1, textAlign: "center", paddingBottom: 6 }]}>{x}</Text>)}
        </View>
        {monthGrid(month).map((row, ri) => (
          <View key={ri} style={{ flexDirection: "row" }}>
            {row.map((d, ci) => {
              if (d == null) return <View key={ci} style={{ flex: 1, height: 44 }} />
              const n = counts.get(dayKey(d)) ?? 0
              const isToday = dayKey(d) === todayKey
              const future = d > today && !isToday
              const r = n ? Math.min(32, 12 + Math.sqrt(n) * 2.4) : 0
              return (
                <Pressable key={ci} onPress={() => onDay(d)} style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center" }} accessibilityLabel={t.dayNotes(new Date(d).getDate(), n)}>
                  {n > 0 && <View style={{ position: "absolute" }}>{isToday ? <View style={[{ width: r, height: r, borderRadius: r / 2 }, TODAY_DOT]} /> : <Orb dark size={r} />}</View>}
                  {n === 0 && isToday && <View style={[{ position: "absolute", width: 22, height: 22, borderRadius: 11 }, TODAY_DOT]} />}
                  <Text style={inter(n ? 500 : 300, 12, { color: n && !isToday ? "#fff" : future ? "rgba(28,31,36,0.3)" : C.sub })}>{new Date(d).getDate()}</Text>
                </Pressable>
              )
            })}
          </View>
        ))}
      </Glass>
      <Glass radius={24} style={{ paddingVertical: 16, paddingHorizontal: 20, marginTop: 22 }}>
        <Text style={inter(200, 30, { color: C.text })}>
          {inMonth.length} <Text style={font(300, 12, { color: C.sub })}>{t.thoughtsUnit}</Text>
        </Text>
        <Text numberOfLines={2} style={cjk(300, 13, { color: C.text, marginTop: 4 })}>{arcLine(inMonth, lang) || t.nothingThisMonth}</Text>
      </Glass>
    </View>
  )
}
