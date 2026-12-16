/** what the date opens: a month of days with a dot for those with notes, then Today and the Week / Month views */
import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { countsByDay, dayKey, monthGrid, monthRange, stepDate, type Note } from "../lib/notes"
import { mix } from "../lib/themes"
import { usePhone } from "./compact"
import { Icon } from "./Icon"
import { tip } from "./NoteTray"
import { useSheetTone } from "./Sheet"
import { inter, NO_RING } from "./theme"

export type Scope = "day" | "week" | "month"

export function Calendar({ notes, date, today, scope, onDay, onScope }: {
  /** the dots follow the tag filter: these are the notes it lets through */
  notes: Note[]
  date: number; today: number; scope: Scope; onDay: (day: number) => void; onScope: (s: Scope) => void
}) {
  const { t, lang, font } = useT()
  const tone = useSheetTone()
  const phone = usePhone()
  const [month, setMonth] = useState(date)
  const counts = countsByDay(notes)
  const L = dates.letters(lang)
  const last = monthRange(month)[0] >= monthRange(today)[0]
  const off = mix(tone.ink, tone.bg, 0.74), day = mix(tone.ink, tone.bg, 0.25)
  const cell = phone ? 42 : 38, chosen = scope === "day" ? dayKey(date) : ""
  const rows = monthGrid(month)
  while (rows.length < 5) rows.push(Array(7).fill(null))
  const arrow = (next: boolean) => {
    const no = next && last, label = next ? t.next1.month : t.back1.month
    return (
      <Pressable onPress={() => setMonth((m) => stepDate("month", m, next ? 1 : -1, today))} disabled={no} accessibilityRole="button" accessibilityLabel={label} aria-disabled={no} {...tip(label)}
        style={({ pressed }) => [{ width: 36, height: 40, marginVertical: -8, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
        <Icon name={next ? "chev" : "left"} size={phone ? 18 : 16} color={no ? off : tone.ink} />
      </Pressable>
    )
  }
  const word = (label: string, on: boolean, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" aria-selected={on} hitSlop={{ left: 10, right: 10 }} style={({ pressed }) => [{ height: 40, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={font(on ? 500 : 400, phone ? 14 : 13.5, { color: on ? tone.ink : tone.sub })}>{label}</Text>
    </Pressable>
  )
  return (
    <View accessibilityLabel={t.calendar}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: phone ? 8 : 10, paddingRight: phone ? 0 : 2, paddingTop: 4, paddingBottom: 12 }}>
        <Text accessibilityRole="header" style={font(600, phone ? 17 : 15.5, { color: tone.ink })}>{dates.monthYear(lang, month)}</Text>
        <View style={{ flexDirection: "row" }}>{arrow(false)}{arrow(true)}</View>
      </View>
      <View style={{ flexDirection: "row" }}>
        {[...L.slice(1), L[0]].map((x, i) => <Text key={i} style={font(400, 11.5, { color: tone.sub, flex: 1, textAlign: "center", height: 22 })}>{x}</Text>)}
      </View>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row" }}>
          {row.map((d, ci) => {
            if (d == null) return <View key={ci} style={{ flex: 1, height: cell }} />
            const k = dayKey(d), n = counts.get(k) ?? 0, on = k === chosen, now = k === dayKey(today), future = d > today
            return (
              <Pressable key={ci} onPress={() => onDay(d)} disabled={future} accessibilityRole="button" aria-selected={on} aria-disabled={future} accessibilityLabel={t.dayNotes(new Date(d).getDate(), n)}
                style={({ pressed }) => [{ flex: 1, height: cell, alignItems: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
                <Text style={inter(on || now ? 600 : 400, 14.5, { color: future ? off : on || now ? tone.ink : day, lineHeight: 32, fontVariant: ["tabular-nums"] })}>{new Date(d).getDate()}</Text>
                {on ? <View style={{ width: 14, height: 1.6, borderRadius: 1, marginTop: -3, backgroundColor: tone.ink }} />
                  : n > 0 && <View style={{ width: 3, height: 3, borderRadius: 1.5, marginTop: -3, backgroundColor: mix(tone.ink, tone.bg, 0.66) }} />}
              </Pressable>
            )
          })}
        </View>
      ))}
      <View style={{ flexDirection: "row", gap: 20, paddingHorizontal: 10 }}>
        {word(t.today, true, () => onDay(today))}
        <View style={{ flex: 1 }} />
        {/* Day only where it leads back: from the Week and Month views */}
        {(scope === "day" ? (["week", "month"] as const) : (["day", "week", "month"] as const)).map((s) => word(t.scopes[s], s === scope, () => onScope(s)))}
      </View>
    </View>
  )
}
