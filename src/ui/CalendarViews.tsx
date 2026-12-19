/** Timeline · Month (a calendar that runs on from month to month: week after week, every day with its notes, a line
 *  each; on phones the months one under the other with marks, and the picked day's notes in a panel at the bottom) and
 *  Week (the week's notes, Monday to Sunday: seven columns; on phones one list, day by day). Both only show: a tap on a
 *  day opens it in Day, a tap on a note opens its day at that note. Classic draws them on a box, Clear Glass on glass,
 *  the other looks on the page itself with hairlines.
 *  Month scrolls by itself (the page around it stands still) and draws only the weeks or months near what is in sight. */
import { memo, useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react"
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import {
  blockAt, blocksInSight, CELL, fitCount, linesIn, monthInSight, monthOrder, monthRows, monthsApart, monthStart, monthTops, monthWeeks, rowsInSight, rowWeek, shownOf, spanKey, weekDays,
  weekRow,
} from "../lib/calendar"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { dayKey, firstLine, hhmm, shownAt, type Note, type Status } from "../lib/notes"
import { alpha, calendarOn, statusOn } from "../lib/themes"
import { usePhone } from "./compact"
import { Glass, Panel } from "./Glass"
import { Icon, Phase } from "./Icon"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

type Days = {
  /** the notes of each day (dayKey → notes in time order), already through the tag filter */
  byDay: Map<string, Note[]>
  /** a day of the shown week; Month: the day it opens at (phones: the picked day) */
  date: number
  today: number
  /** open the day in Day; with a note, at that note */
  onDay: (day: number, note?: Note) => void
}
type Common = Days & { /** wide: the height there is */ room: number }

/** what the page does to Month from outside (‹ ›, the calendar under the date) */
export type MonthHandle = {
  /** a month up or down */
  step: (n: number) => void
  /** bring this day in sight (nothing moves if it is) */
  toDay: (day: number) => void
}
type MonthProps = Days & {
  /** phones: pick a day (its notes are listed in the panel at the bottom) */
  onPick: (day: number) => void
  /** phones: what to say for a day without notes */
  empty: string
  /** the month in sight changed (its first day): the bar names it */
  onMonth: (first: number) => void
  ctl: RefObject<MonthHandle | null>
  /** the page's margins around it */
  pad: { x: number; top: number; bottom: number }
}

/** phones: so many of a day's notes are listed, the rest is "+N more" */
const WEEK_ROWS = 5, MONTH_ROWS = 30
/** Month reaches so many months back from today and ahead of it (only what is near is drawn) */
const BACK = 240, AHEAD = 60
const hook = (o: Record<string, string | false | undefined>) => ({ dataSet: Object.fromEntries(Object.entries(o).filter(([, v]) => v)) }) as object
const TABULAR = { fontVariant: ["tabular-nums"] } as const

/** what the calendar stands on */
function useBoxed() {
  const t = useTheme()
  return !!t.classic || t.surface === "glass"
}
/** `style`: the box's own; `plain`: what holds on the page too (its size) */
function Box({ children, style, plain }: { children: ReactNode; style?: StyleProp<ViewStyle>; plain?: StyleProp<ViewStyle> }) {
  const t = useTheme()
  if (t.classic) return <Panel radius={26} style={[style, plain]}>{children}</Panel>
  if (t.surface === "glass") return <Glass dark={t.dark} radius={26} style={[style, plain]}>{children}</Glass>
  return <View style={plain}>{children}</View>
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

/** a day's number: today on a filled circle, a picked day in a ring, empty days to come pale. With `label` (the first of
 *  a month, "1 Jan"): the words, a little stronger */
function Num({ day, size, today, picked, faint, c, label }: { day: number; size: number; today: boolean; picked?: boolean; faint: boolean; c: Cal; label?: string }) {
  const th = useTheme()
  const { font } = useT()
  if (label) return (
    <View style={[{ height: size, borderRadius: size / 2, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: today ? 9 : 7 }, today && { backgroundColor: th.ink }]}>
      <Text numberOfLines={1} style={font(600, Math.round(size * 5.2) / 10, { color: today ? th.bg : faint ? c.sub : th.ink, ...TABULAR })}>{label}</Text>
    </View>
  )
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center" }, today ? { backgroundColor: th.ink } : picked ? { borderWidth: 1.4, borderColor: th.ink } : null]}>
      <Text style={inter(today ? 600 : 400, Math.round(size * 5.2) / 10, { color: today ? th.bg : faint ? c.faint : c.num, ...TABULAR })}>{new Date(day).getDate()}</Text>
    </View>
  )
}

const letters = (lang: "en" | "zh") => { const L = dates.letters(lang); return [...L.slice(1), L[0]] }
// a note of files only shows its first file's name
const words = (n: Note, none: string) => firstLine(n.body) || n.files?.[0]?.name || none

// ---------------------------------------------------------------- Month

export function MonthView(p: MonthProps) {
  return usePhone() ? <MonthPhone {...p} /> : <MonthWide {...p} />
}

/** what a scroller's place is known by: where it is, and what is told when it moves */
type Sight = { y: number; month: number; aim: number; until: number }
const sight = (): Sight => ({ y: 0, month: 0, aim: 0, until: 0 })
/** so far a move is animated; further it is a jump (nobody watches years go by) */
const NEAR = 2400

// ---- wide: one list of weeks. The weekday letters stand still, the weeks scroll under them ----
const LETTERS = 31, SPARE = 6
function MonthWide({ byDay, date, today, onDay, onMonth, ctl, pad }: MonthProps) {
  const { lang, font } = useT()
  const c = useCal()
  const [first] = useState(() => monthStart(today, -BACK)) // row 0 is its week; kept, so midnight moves nothing
  const count = useMemo(() => weekRow(first, monthStart(first, BACK + AHEAD + 1) - 1) + 1, [first])
  const [room, setRoom] = useState(0) // the height the weeks have
  const { rows, h, lines } = monthRows(room), view = rows * h
  const sc = useRef<ScrollViewInstance>(null)
  const at = useRef(sight()), top = useRef<number | null>(null) // the week at the top (with its part): kept when the height changes
  const [win, setWin] = useState<[number, number]>([0, -1])
  const cb = useRef({ onDay, onMonth })
  cb.current = { onDay, onMonth }
  const open = useCallback((d: number, n?: Note) => cb.current.onDay(d, n), [])
  // the list is at `y`: draw the weeks around it, tell the month that fills most of what is seen
  const look = (y: number) => {
    at.current.y = y
    top.current = y / h
    const w = rowsInSight(y, h, view, count, SPARE)
    setWin((x) => (x[0] === w[0] && x[1] === w[1] ? x : w))
    const m = monthInSight(first, h, y, view)
    if (m !== at.current.month) { at.current.month = m; cb.current.onMonth(m) }
  }
  const go = (y: number, animated: boolean) => {
    const to = Math.max(0, Math.min(count * h - view, y))
    if (!animated) look(to)
    sc.current?.scrollTo({ y: to, animated })
  }
  // opening: the week of `date` is the second in sight (today's, unless another day was open). A new height: the same week on top
  const start = useRef<{ x: number; y: number } | null>(null)
  if (room > 0 && !start.current) start.current = { x: 0, y: Math.max(0, (weekRow(first, date) - 1) * h) }
  useLayoutEffect(() => {
    if (room > 0) go((top.current ?? weekRow(first, date) - 1) * h, false)
  }, [h, room > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ctl, () => ({
    step: (n) => {
      const a = at.current, m = monthStart(Date.now() < a.until ? a.aim : a.month, n) // while one move runs, the next counts from where it goes
      if (m < first || m > monthStart(first, BACK + AHEAD)) return
      a.aim = m
      a.until = Date.now() + 700
      go(weekRow(first, m) * h, true)
    },
    toDay: (day) => {
      const y = weekRow(first, day) * h
      if (y >= at.current.y && y + h <= at.current.y + view) return
      go(y - h, Math.abs(y - h - at.current.y) < NEAR)
    },
  }))
  const weeks: ReactNode[] = []
  for (let i = win[0]; i <= win[1]; i++) weeks.push(<WeekRow key={i} week={rowWeek(first, i)} top={i * h} h={h} lines={lines} byDay={byDay} today={today} onDay={open} />)
  return (
    <View style={{ flex: 1, paddingHorizontal: pad.x, paddingTop: pad.top, paddingBottom: pad.bottom }}>
      <Box style={{ paddingTop: 10, paddingBottom: 14, paddingHorizontal: 14 }} plain={{ flex: 1 }}>
        <View {...hook({ month: "1" })} style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", height: LETTERS }}>
            {letters(lang).map((x, i) => <Text key={i} style={font(500, 11, { color: c.sub, flex: 1, paddingHorizontal: 10, lineHeight: 30 })}>{x}</Text>)}
          </View>
          <View style={{ flex: 1 }} onLayout={(e) => setRoom(Math.floor(e.nativeEvent.layout.height))}>
            {room > 0 && (
              <ScrollView ref={sc} {...hook({ monthscroll: "1" })} style={{ flexGrow: 0, height: view }} contentOffset={start.current ?? undefined} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
                onScroll={(e) => look(e.nativeEvent.contentOffset.y)}>
                <View style={{ height: count * h }}>{weeks}</View>
              </ScrollView>
            )}
          </View>
        </View>
      </Box>
    </View>
  )
}

/** one week of the list: seven days, each its number (the first of a month with the month: "1 Jan"), its first notes a
 *  line each, and "+N more". Drawn once: scrolling only brings weeks in and takes them out */
const WeekRow = memo(function WeekRow({ week, top, h, lines, byDay, today, onDay }: { week: number; top: number; h: number; lines: number; byDay: Map<string, Note[]>; today: number; onDay: (day: number, note?: Note) => void }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const cells = useMemo(() => weekDays(week).map((day) => {
    const key = dayKey(day), list = byDay.get(key), count = list?.length ?? 0
    const { shown, more } = shownOf(count, lines)
    // days to come hold nothing yet: their number is pale, and there is nothing to open
    return { day, key, first: new Date(day).getDate() === 1, idle: day > today && !count, count, top: shown ? monthOrder(list!).slice(0, shown) : [], more }
  }), [week, byDay, today, lines])
  const todayKey = dayKey(today)
  return (
    <View {...hook({ weekrow: dayKey(week) })} style={{ position: "absolute", left: 0, right: 0, top, height: h, flexDirection: "row" }}>
      {cells.map((d, ci) => {
        const now = d.key === todayKey
        return (
          <View key={d.key} {...hook({ cell: d.key, today: now && "1", first: d.first && "1", future: d.idle && "1" })}
            style={{ flex: 1, minWidth: 0, height: h, overflow: "hidden", borderTopWidth: 1, borderTopColor: th.hair, borderLeftWidth: ci ? 1 : 0, borderLeftColor: th.hair, backgroundColor: now ? c.tint : undefined }}>
            {/* the whole cell opens the day; the notes lie on top of it, each a button of its own */}
            <Pressable onPress={() => onDay(d.day)} disabled={d.idle} accessibilityRole="button" aria-disabled={d.idle} accessibilityLabel={t.dayNotes(new Date(d.day).getDate(), d.count)} {...hook({ day: d.key })}
              style={({ pressed }) => [StyleSheet.absoluteFill, pressed && { backgroundColor: alpha(th.ink, 0.05) }, NO_RING]} />
            <View pointerEvents="box-none" style={{ paddingTop: CELL.top, paddingHorizontal: 8 }}>
              <View pointerEvents="none" style={{ marginLeft: -2, marginBottom: CELL.gap }}>
                <Num day={d.day} size={CELL.number} today={now} faint={d.idle} c={c} label={d.first ? dates.dayMonth(lang, d.day) : undefined} />
              </View>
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
  )
})

// ---- phones: the months one under the other (a title and its days with their marks), the picked day's notes below ----
const BLOCK = { title: 30, row: 36, gap: 6 } as const
const MONTHS = BACK + AHEAD + 1
function MonthPhone({ byDay, date, today, onDay, onPick, empty, onMonth, ctl, pad }: MonthProps) {
  const { lang, font } = useT()
  const th = useTheme(), c = useCal()
  const boxed = useBoxed()
  const bottom = useSafeAreaInsets().bottom
  const [first] = useState(() => monthStart(today, -BACK))
  const tops = useMemo(() => monthTops(first, MONTHS, BLOCK), [first])
  const [all, setAll] = useState(0) // the height of the months and the panel together
  const [view, setView] = useState(0) // the height the months have
  const panel = all > 0 ? Math.max(Math.min(184, Math.round(all * 0.5)), Math.min(320, Math.round(all * 0.4))) : 0 // the day's panel: about two fifths
  const sc = useRef<ScrollViewInstance>(null)
  const at = useRef(sight())
  const [win, setWin] = useState<[number, number]>([0, -1])
  const cb = useRef({ onPick, onMonth })
  cb.current = { onPick, onMonth }
  const pick = useCallback((d: number) => cb.current.onPick(d), [])
  const block = (day: number) => Math.max(0, Math.min(MONTHS - 1, monthsApart(first, day)))
  // the months are at `y`: draw those around it, tell the month whose block the upper part of what is seen is in
  const look = (y: number) => {
    at.current.y = y
    const w = blocksInSight(tops, y, view, 320)
    setWin((x) => (x[0] === w[0] && x[1] === w[1] ? x : w))
    const m = monthStart(first, blockAt(tops, y + Math.min(96, view / 3)))
    if (m !== at.current.month) { at.current.month = m; cb.current.onMonth(m) }
  }
  const go = (y: number, animated: boolean) => {
    const to = Math.max(0, Math.min(tops[MONTHS] - view, y))
    if (!animated) look(to)
    sc.current?.scrollTo({ y: to, animated })
  }
  // opening: the month of `date` on top, the next one under it. A new height: where it was
  const start = useRef<{ x: number; y: number } | null>(null), placed = useRef(false)
  if (view > 0 && !start.current) start.current = { x: 0, y: tops[block(date)] }
  useLayoutEffect(() => {
    if (view <= 0) return
    go(placed.current ? at.current.y : tops[block(date)], false)
    placed.current = true
  }, [view]) // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ctl, () => ({
    step: (n) => {
      const a = at.current, m = monthStart(Date.now() < a.until ? a.aim : a.month, n)
      if (m < first || m > monthStart(first, MONTHS - 1)) return
      a.aim = m
      a.until = Date.now() + 700
      go(tops[block(m)], true)
    },
    toDay: (day) => {
      const k = block(day)
      if (tops[k] >= at.current.y && tops[k + 1] - BLOCK.gap <= at.current.y + view) return
      go(tops[k], Math.abs(tops[k] - at.current.y) < NEAR)
    },
  }))
  const pickedKey = dayKey(date), pickedIn = block(date)
  const blocks: ReactNode[] = []
  for (let k = win[0]; k <= win[1]; k++) blocks.push(<MonthBlock key={k} month={monthStart(first, k)} top={tops[k]} byDay={byDay} today={today} picked={k === pickedIn ? pickedKey : ""} onPick={pick} />)
  return (
    <View style={{ flex: 1, paddingHorizontal: pad.x, paddingTop: pad.top, paddingBottom: pad.bottom + bottom }} onLayout={(e) => setAll(Math.floor(e.nativeEvent.layout.height - pad.top - pad.bottom - bottom))}>
      <Box style={{ paddingHorizontal: 8, paddingTop: 4, paddingBottom: 8 }} plain={{ flex: 1 }}>
        <View {...hook({ month: "1" })} style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: th.hair }}>
            {letters(lang).map((x, i) => <Text key={i} style={font(500, 10.5, { color: c.sub, flex: 1, textAlign: "center", lineHeight: 14, paddingTop: 6, paddingBottom: 5 })}>{x}</Text>)}
          </View>
          <View style={{ flex: 1 }} onLayout={(e) => setView(Math.floor(e.nativeEvent.layout.height))}>
            {view > 0 && (
              <ScrollView ref={sc} {...hook({ monthscroll: "1" })} style={{ flex: 1 }} contentOffset={start.current ?? undefined} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
                onScroll={(e) => look(e.nativeEvent.contentOffset.y)}>
                <View style={{ height: tops[MONTHS] }}>{blocks}</View>
              </ScrollView>
            )}
          </View>
        </View>
      </Box>
      {boxed && <View style={{ height: 10 }} />}
      {panel > 0 && (
        <Box style={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 6 }} plain={[{ height: panel }, !boxed && { borderTopWidth: 1, borderTopColor: th.hair }]}>
          <DayPanel byDay={byDay} date={date} today={today} onDay={onDay} empty={empty} />
        </Box>
      )}
    </View>
  )
}

/** one month: its name, then its days (the days of the months beside it are left out: they stand in their own) */
const MonthBlock = memo(function MonthBlock({ month, top, byDay, today, picked, onPick }: { month: number; top: number; byDay: Map<string, Note[]>; today: number; /** the picked day, if it is in this month */ picked: string; onPick: (day: number) => void }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const cells = useMemo(() => monthWeeks(month).map((row) => row.map((day) => {
    if (monthStart(day) !== month) return null
    const key = dayKey(day), list = byDay.get(key)
    return { day, key, idle: day > today && !list, count: list?.length ?? 0, marks: list ? monthOrder(list).slice(0, 3).map((n) => n.status) : [] }
  })), [month, byDay, today])
  const todayKey = dayKey(today)
  return (
    <View {...hook({ block: dayKey(month) })} style={{ position: "absolute", left: 0, right: 0, top }}>
      <Text accessibilityRole="header" numberOfLines={1} style={font(600, 13, { color: th.ink, height: BLOCK.title, lineHeight: 18, paddingTop: 9, paddingHorizontal: 12 })}>{dates.monthYear(lang, month)}</Text>
      {cells.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row", height: BLOCK.row }}>
          {row.map((d, ci) => {
            if (!d) return <View key={ci} style={{ flex: 1 }} />
            const now = d.key === todayKey, on = d.key === picked
            return (
              <Pressable key={d.key} onPress={() => onPick(d.day)} disabled={d.idle} accessibilityRole="button" aria-selected={on} aria-disabled={d.idle} accessibilityLabel={t.dayNotes(new Date(d.day).getDate(), d.count)}
                {...hook({ cell: d.key, today: now && "1", picked: on && "1", future: d.idle && "1" })}
                style={({ pressed }) => [{ flex: 1, height: BLOCK.row, alignItems: "center", paddingTop: 1, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Num day={d.day} size={24} today={now} picked={on} faint={d.idle} c={c} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 3, height: 7, marginTop: 2 }}>
                  {d.marks.map((s, i) => <Mark key={i} status={s} size={7} c={c} />)}
                </View>
              </Pressable>
            )
          })}
        </View>
      ))}
    </View>
  )
})

/** phones, under the months: the picked day ("Today · Tue 15 Dec · 17 notes", a tap opens it) and its notes, which scroll
 *  inside the panel (the months above stay where they are) */
function DayPanel({ byDay, date, today, onDay, empty }: Days & { empty: string }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const boxed = useBoxed()
  const key = dayKey(date), list = byDay.get(key)
  const { shown, more } = shownOf(list?.length ?? 0, MONTH_ROWS)
  const rows = useMemo(() => (list ? monthOrder(list).slice(0, shown) : []), [list, shown])
  const label = dates.dayFull(lang, date, key === dayKey(today))
  return (
    <View {...hook({ daypanel: key })} style={{ flex: 1, paddingHorizontal: boxed ? 0 : 10 }}>
      <Pressable onPress={() => onDay(date)} accessibilityRole="button" accessibilityLabel={t.openDay(label)} {...hook({ dayopen: key })}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 44, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Text numberOfLines={1} style={font(500, 14, { color: th.ink, flexShrink: 1 })}>{label}</Text>
        <Text style={font(400, 12, { color: c.sub, marginLeft: 8, marginTop: 1 })}>{t.nNotes(list?.length ?? 0)}</Text>
        <View style={{ flex: 1 }} />
        <Icon name="chev" size={14} sw={1.8} color={c.sub} />
      </Pressable>
      {/* a new day begins at its top */}
      <ScrollView key={key} {...hook({ dayscroll: "1" })} style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        {rows.map((n) => <ListRow key={n.id} note={n} onPress={() => onDay(date, n)} c={c} />)}
        {more > 0 && <MoreRow n={more} id={key} onPress={() => onDay(date)} c={c} />}
        {!list && <Text style={font(400, 14, { color: c.sub, lineHeight: 20, paddingTop: 10, paddingBottom: 8, borderTopWidth: 1, borderTopColor: th.hair })}>{empty}</Text>}
      </ScrollView>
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
