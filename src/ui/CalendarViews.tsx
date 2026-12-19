/** Timeline · Month (a calendar: every day with its notes, a line each; on phones marks, and the picked day's notes under
 *  the grid) and Week (the week's notes, Monday to Sunday: seven columns; on phones one list, day by day). Both only show:
 *  a tap on a day opens it in Day, a tap on a note opens its day at that note. Classic draws them on a box, Clear Glass
 *  on glass, the other looks on the page itself with hairlines. */
import { useMemo, useState, type ReactNode } from "react"
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native"
import { CELL, fitCount, linesIn, monthCell, monthOrder, monthWeeks, shownOf, spanKey, weekDays } from "../lib/calendar"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { dayKey, firstLine, hhmm, monthRange, shownAt, type Note, type Status } from "../lib/notes"
import { alpha, calendarOn, statusOn } from "../lib/themes"
import { usePhone } from "./compact"
import { Glass, Panel } from "./Glass"
import { Icon, Phase } from "./Icon"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

type Common = {
  /** the notes of each day (dayKey → notes in time order), already through the tag filter */
  byDay: Map<string, Note[]>
  /** a day of the shown week or month (phones, Month: the picked day) */
  date: number
  today: number
  /** open the day in Day; with a note, at that note */
  onDay: (day: number, note?: Note) => void
  /** wide: the height there is */
  room: number
}

/** phones: so many of a day's notes are listed, the rest is "+N more" */
const WEEK_ROWS = 5, MONTH_ROWS = 8
const hook = (o: Record<string, string | false | undefined>) => ({ dataSet: Object.fromEntries(Object.entries(o).filter(([, v]) => v)) }) as object
const TABULAR = { fontVariant: ["tabular-nums"] } as const

/** what the calendar stands on */
function useBoxed() {
  const t = useTheme()
  return !!t.classic || t.surface === "glass"
}
function Box({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme()
  if (t.classic) return <Panel radius={26} style={style}>{children}</Panel>
  if (t.surface === "glass") return <Glass dark={t.dark} radius={26} style={style}>{children}</Glass>
  return <View>{children}</View>
}
const useCal = () => { const th = useTheme(); return useMemo(() => calendarOn(th), [th]) }
type Cal = ReturnType<typeof calendarOn>

/** a note's mark: its status as a small moon in the status's colour, or a grey dot for a plain thought */
function Mark({ status, size, c }: { status?: Status; size: number; c: Cal }) {
  const th = useTheme()
  if (!status) return <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}><View style={{ width: size * 0.46, height: size * 0.46, borderRadius: size, backgroundColor: c.mark }} /></View>
  const col = statusOn(status, th).moon
  return <Phase r={(size - 2) / 2} f={STATUS_PHASE[status]} color={col} ring={col} />
}

/** a day's number: today on a filled circle, a picked day in a ring, other months and days to come pale */
function Num({ day, size, today, picked, faint, c }: { day: number; size: number; today: boolean; picked?: boolean; faint: boolean; c: Cal }) {
  const th = useTheme()
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center" }, today ? { backgroundColor: th.ink } : picked ? { borderWidth: 1.4, borderColor: th.ink } : null]}>
      <Text style={inter(today ? 600 : 400, Math.round(size * 5.2) / 10, { color: today ? th.bg : faint ? c.faint : c.num, ...TABULAR })}>{new Date(day).getDate()}</Text>
    </View>
  )
}

const letters = (lang: "en" | "zh") => { const L = dates.letters(lang); return [...L.slice(1), L[0]] }
const words = (n: Note, none: string) => firstLine(n.body) || none

// ---------------------------------------------------------------- Month

export function MonthView(p: Common & { /** phones: pick a day (its notes are listed under the grid) */ onPick: (day: number) => void; /** phones: what to say for a day without notes */ empty: string }) {
  return usePhone() ? <MonthPhone {...p} /> : p.room > 0 ? <MonthWide {...p} /> : null
}

function useMonth(date: number) {
  const key = spanKey("month", date)
  return useMemo(() => ({ weeks: monthWeeks(date), from: monthRange(date)[0], to: monthRange(date)[1] }), [key]) // eslint-disable-line react-hooks/exhaustive-deps
}

function MonthWide(p: Common) {
  const boxed = useBoxed()
  return <Box style={{ paddingTop: 10, paddingBottom: 14, paddingHorizontal: 14 }}><MonthGrid {...p} room={p.room - (boxed ? 24 : 0)} /></Box>
}

const LETTERS = 31
function MonthGrid({ byDay, date, today, room, onDay }: Common) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const { weeks, from, to } = useMonth(date)
  const { h, lines } = monthCell(room - LETTERS, weeks.length)
  // each day's first few notes, once: only these are drawn
  const cells = useMemo(() => weeks.map((row) => row.map((day) => {
    const key = dayKey(day), out = day < from || day >= to, future = day > today
    const list = out || future ? undefined : byDay.get(key)
    const { shown, more } = shownOf(list?.length ?? 0, lines)
    return { day, key, out, future, count: list?.length ?? 0, top: shown ? monthOrder(list!).slice(0, shown) : [], more }
  })), [weeks, from, to, today, byDay, lines])
  const todayKey = dayKey(today)
  return (
    <View {...hook({ month: dayKey(from) })}>
      <View style={{ flexDirection: "row", height: LETTERS }}>
        {letters(lang).map((x, i) => <Text key={i} style={font(500, 11, { color: c.sub, flex: 1, paddingHorizontal: 10, lineHeight: 30 })}>{x}</Text>)}
      </View>
      {cells.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row" }}>
          {row.map((d, ci) => {
            const now = d.key === todayKey
            return (
              <View key={d.key} {...hook({ cell: d.key, today: now && "1", out: d.out && "1", future: d.future && "1" })}
                style={{ flex: 1, minWidth: 0, height: h, borderTopWidth: 1, borderTopColor: th.hair, borderLeftWidth: ci ? 1 : 0, borderLeftColor: th.hair, backgroundColor: now ? c.tint : undefined }}>
                {/* the whole cell opens the day; the notes lie on top of it, each a button of its own */}
                <Pressable onPress={() => onDay(d.day)} disabled={d.future} accessibilityRole="button" aria-disabled={d.future} accessibilityLabel={t.dayNotes(new Date(d.day).getDate(), d.count)} {...hook({ day: d.key })}
                  style={({ pressed }) => [StyleSheet.absoluteFill, pressed && { backgroundColor: alpha(th.ink, 0.05) }, NO_RING]} />
                <View pointerEvents="box-none" style={{ paddingTop: CELL.top, paddingHorizontal: 8 }}>
                  <View pointerEvents="none" style={{ marginLeft: -2, marginBottom: CELL.gap }}><Num day={d.day} size={CELL.number} today={now} faint={d.out || d.future} c={c} /></View>
                  {d.top.map((n) => (
                    <Pressable key={n.id} onPress={() => onDay(d.day, n)} accessibilityRole="button" {...hook({ calnote: n.id })}
                      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, height: CELL.line, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                      <Mark status={n.status} size={11} c={c} />
                      <Text numberOfLines={1} style={cjk(400, 12.5, { color: n.status === "done" ? c.sub : th.ink, lineHeight: 18, flex: 1, minWidth: 0 })}>{words(n, t.untitled)}</Text>
                    </Pressable>
                  ))}
                  {d.more > 0 && <View pointerEvents="none" {...hook({ more: d.key })}><Text numberOfLines={1} style={font(400, 11.5, { color: c.sub, lineHeight: 15, paddingLeft: 17, paddingTop: 1 })}>{t.nMore(d.more)}</Text></View>}
                </View>
              </View>
            )
          })}
        </View>
      ))}
    </View>
  )
}

function MonthPhone({ byDay, date, today, onDay, onPick, empty }: Common & { onPick: (day: number) => void; empty: string }) {
  const boxed = useBoxed()
  return (
    <View>
      <Box style={{ padding: 8 }}><MonthMarks byDay={byDay} date={date} today={today} onPick={onPick} /></Box>
      <View style={{ height: boxed ? 10 : 6 }} />
      <Box style={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8 }}><DayPanel byDay={byDay} date={date} today={today} onDay={onDay} empty={empty} /></Box>
    </View>
  )
}

function MonthMarks({ byDay, date, today, onPick }: Pick<Common, "byDay" | "date" | "today"> & { onPick: (day: number) => void }) {
  const { t, lang, font } = useT()
  const c = useCal()
  const { weeks, from, to } = useMonth(date)
  const cells = useMemo(() => weeks.map((row) => row.map((day) => {
    const key = dayKey(day), out = day < from || day >= to, future = day > today
    const list = out || future ? undefined : byDay.get(key)
    return { day, key, out, future, count: list?.length ?? 0, marks: list ? monthOrder(list).slice(0, 3).map((n) => n.status) : [] }
  })), [weeks, from, to, today, byDay])
  const todayKey = dayKey(today), pickedKey = dayKey(date)
  return (
    <View {...hook({ month: dayKey(from) })}>
      <View style={{ flexDirection: "row" }}>
        {letters(lang).map((x, i) => <Text key={i} style={font(500, 10.5, { color: c.sub, flex: 1, textAlign: "center", lineHeight: 14, paddingTop: 6, paddingBottom: 4 })}>{x}</Text>)}
      </View>
      {cells.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row" }}>
          {row.map((d) => {
            const now = d.key === todayKey, on = d.key === pickedKey
            return (
              <Pressable key={d.key} onPress={() => onPick(d.day)} disabled={d.future} accessibilityRole="button" aria-selected={on} aria-disabled={d.future} accessibilityLabel={t.dayNotes(new Date(d.day).getDate(), d.count)}
                {...hook({ cell: d.key, today: now && "1", picked: on && "1", out: d.out && "1", future: d.future && "1" })}
                style={({ pressed }) => [{ flex: 1, height: 48, alignItems: "center", paddingTop: 4, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Num day={d.day} size={26} today={now} picked={on} faint={d.out || d.future} c={c} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 3, height: 8, marginTop: 4 }}>
                  {d.marks.map((s, i) => <Mark key={i} status={s} size={8} c={c} />)}
                </View>
              </Pressable>
            )
          })}
        </View>
      ))}
    </View>
  )
}

/** phones, under the month: the picked day ("Today · Tue 15 Dec · 17 notes", a tap opens it) and its first notes */
function DayPanel({ byDay, date, today, onDay, empty }: Pick<Common, "byDay" | "date" | "today" | "onDay"> & { empty: string }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const boxed = useBoxed()
  const key = dayKey(date), list = byDay.get(key)
  const { shown, more } = shownOf(list?.length ?? 0, MONTH_ROWS)
  const rows = useMemo(() => (list ? monthOrder(list).slice(0, shown) : []), [list, shown])
  const label = dates.dayFull(lang, date, key === dayKey(today))
  return (
    <View {...hook({ daypanel: key })} style={{ paddingHorizontal: boxed ? 0 : 10 }}>
      <Pressable onPress={() => onDay(date)} accessibilityRole="button" accessibilityLabel={t.openDay(label)} {...hook({ dayopen: key })}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 44, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Text numberOfLines={1} style={font(500, 14, { color: th.ink, flexShrink: 1 })}>{label}</Text>
        <Text style={font(400, 12, { color: c.sub, marginLeft: 8, marginTop: 1 })}>{t.nNotes(list?.length ?? 0)}</Text>
        <View style={{ flex: 1 }} />
        <Icon name="chev" size={14} sw={1.8} color={c.sub} />
      </Pressable>
      {rows.map((n) => <ListRow key={n.id} note={n} onPress={() => onDay(date, n)} c={c} />)}
      {more > 0 && <MoreRow n={more} id={key} onPress={() => onDay(date)} c={c} />}
      {!list && <Text style={font(400, 14, { color: c.sub, lineHeight: 20, paddingTop: 10, paddingBottom: 8, borderTopWidth: 1, borderTopColor: th.hair })}>{empty}</Text>}
    </View>
  )
}

/** phones: one note in a day's list: its mark, its time, its first line */
function ListRow({ note: n, onPress, c }: { note: Note; onPress: () => void; c: Cal }) {
  const { t } = useT()
  const th = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" {...hook({ calnote: n.id })}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 9, minHeight: 41, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Mark status={n.status} size={12} c={c} />
      <Text style={inter(400, 11.5, { color: c.sub, width: 35, ...TABULAR })}>{hhmm(shownAt(n))}</Text>
      <Text numberOfLines={1} style={cjk(400, 14.5, { color: n.status === "done" ? c.sub : th.ink, lineHeight: 21, flex: 1, minWidth: 0 })}>{words(n, t.untitled)}</Text>
    </Pressable>
  )
}
function MoreRow({ n, id, onPress, c }: { n: number; id: string; onPress: () => void; c: Cal }) {
  const { t, font } = useT()
  const th = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" {...hook({ more: id })} style={({ pressed }) => [{ minHeight: 38, justifyContent: "center", borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={font(400, 12.5, { color: c.sub, paddingLeft: 21 })}>{t.nMore(n)}</Text>
    </Pressable>
  )
}

// ---------------------------------------------------------------- Week

export function WeekView(p: Common) {
  return usePhone() ? <WeekPhone {...p} /> : p.room > 0 ? <WeekWide {...p} /> : null
}

function WeekWide(p: Common) {
  const boxed = useBoxed()
  return <Box style={{ paddingTop: 6, paddingBottom: 14, paddingHorizontal: 14 }}><WeekColumns {...p} room={Math.max(360, p.room - (boxed ? 20 : 0))} /></Box>
}

/** a note in a column: 6 + its time (16) + 2 + its words (17 a line) + 7, and the hairline under it */
const ITEM = { one: 49, two: 66, more: 26, head: 55, pad: 10 } as const
function WeekColumns({ byDay, date, today, room, onDay }: Common) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const key = spanKey("week", date)
  const days = useMemo(() => weekDays(date), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const [w, setW] = useState(0) // the grid's width: how long a line of words is
  const col = w > 0 ? w / 7 - 2 * ITEM.pad - 1 : 0
  // each day's notes as far as its column holds them, once
  const cols = useMemo(() => days.map((day) => {
    const future = day > today, list = future ? [] : byDay.get(dayKey(day)) ?? []
    const first = list.slice(0, Math.ceil(room / ITEM.one) + 1) // more than these never fit
    const n = fitCount(first.map((x) => (col > 0 && linesIn(words(x, ""), col, 12.5) === 1 ? ITEM.one : ITEM.two)), room - ITEM.head, ITEM.more)
    return { day, key: dayKey(day), future, count: list.length, shown: first.slice(0, n), more: list.length - n }
  }), [days, today, byDay, room, col])
  const todayKey = dayKey(today)
  return (
    <View {...hook({ week: dayKey(days[0]) })} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: "row", height: room }}>
      {cols.map((d, i) => {
        const now = d.key === todayKey
        return (
          <View key={d.key} {...hook({ col: d.key, today: now && "1", future: d.future && "1" })}
            style={{ flex: 1, minWidth: 0, overflow: "hidden", paddingHorizontal: ITEM.pad, paddingTop: 10, borderLeftWidth: i ? 1 : 0, borderLeftColor: th.hair, backgroundColor: now ? c.tint : undefined }}>
            <Pressable onPress={() => onDay(d.day)} disabled={d.future} accessibilityRole="button" aria-disabled={d.future} accessibilityLabel={t.openDay(`${dates.dayFull(lang, d.day, now)}, ${t.nNotes(d.count)}`)} {...hook({ day: d.key })}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 7, paddingBottom: 10, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text numberOfLines={1} style={font(500, 11, { color: d.future ? c.faint : c.sub, letterSpacing: 0.3, textTransform: "uppercase" })}>{dates.weekdayShort(lang, d.day)}</Text>
              <Num day={d.day} size={26} today={now} faint={d.future} c={c} />
            </Pressable>
            {d.shown.map((n) => (
              <Pressable key={n.id} onPress={() => onDay(d.day, n)} accessibilityRole="button" {...hook({ calnote: n.id })}
                style={({ pressed }) => [{ paddingTop: 6, paddingBottom: 7, borderBottomWidth: 1, borderBottomColor: alpha(th.ink, th.dark ? 0.09 : 0.06), opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 16 }}>
                  <Mark status={n.status} size={11} c={c} />
                  <Text style={inter(400, 11, { color: c.sub, ...TABULAR })}>{hhmm(shownAt(n))}</Text>
                </View>
                <Text numberOfLines={2} style={cjk(400, 12.5, { color: n.status === "done" ? c.sub : th.ink, lineHeight: 17, marginTop: 2 })}>{words(n, t.untitled)}</Text>
              </Pressable>
            ))}
            {d.more > 0 && (
              <Pressable onPress={() => onDay(d.day)} accessibilityRole="button" {...hook({ more: d.key })} style={({ pressed }) => [{ paddingTop: 8, paddingBottom: 4, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Text numberOfLines={1} style={font(400, 11.5, { color: c.sub, lineHeight: 15 })}>{t.nMore(d.more)}</Text>
              </Pressable>
            )}
          </View>
        )
      })}
    </View>
  )
}

function WeekPhone(p: Common) {
  return <Box style={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8 }}><WeekList {...p} /></Box>
}

function WeekList({ byDay, date, today, onDay }: Common) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const boxed = useBoxed()
  const key = spanKey("week", date)
  const days = useMemo(() => weekDays(date), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const todayKey = dayKey(today)
  return (
    <View {...hook({ week: dayKey(days[0]) })} style={{ paddingHorizontal: boxed ? 0 : 10 }}>
      {days.map((day) => {
        const k = dayKey(day), now = k === todayKey, future = day > today
        const list = future ? undefined : byDay.get(k)
        const { shown, more } = shownOf(list?.length ?? 0, WEEK_ROWS)
        const label = dates.dayInWeek(lang, day, now)
        return (
          <View key={k} {...hook({ col: k, today: now && "1", future: future && "1" })}>
            <Pressable onPress={() => onDay(day)} disabled={future} accessibilityRole="button" aria-disabled={future} accessibilityLabel={t.openDay(dates.dayFull(lang, day, now))} {...hook({ day: k })}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 42, paddingTop: 6, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text numberOfLines={1} style={font(500, 14, { color: future ? c.faint : th.ink })}>{label}</Text>
              {!future && <Text style={font(400, 12, { color: c.sub, marginLeft: 8, marginTop: 1 })}>{t.nNotes(list?.length ?? 0)}</Text>}
            </Pressable>
            {list?.slice(0, shown).map((n) => <ListRow key={n.id} note={n} onPress={() => onDay(day, n)} c={c} />)}
            {more > 0 && <MoreRow n={more} id={k} onPress={() => onDay(day)} c={c} />}
          </View>
        )
      })}
    </View>
  )
}
