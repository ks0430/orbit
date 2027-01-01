/** Timeline · Month (a calendar that runs on from month to month: week after week, every day with its notes, a line
 *  each; on phones the months one under the other, in ui/MonthGrid) and
 *  Week (the week's notes, Monday to Sunday: seven columns; on phones one list, day by day). Both only show: a tap on a
 *  day opens it in Day, a tap on a note opens its day at that note. Classic draws them on a box, Clear Glass on glass,
 *  the other looks on the page itself with hairlines.
 *  Days to come are days like the others: they hold what is planned, open with a tap, and an empty one opens ready to
 *  write (wide: a quiet "+" under the mouse). An important note leads its day with a star in place of its mark; a timed
 *  one shows its time, a repeating one the repeat mark; its later repeats stand on their days as lighter lines (ghosts,
 *  lib/plan: not notes, a tap leads to the real one).
 *  Month scrolls by itself (the page around it stands still) and draws only the weeks or months near what is in sight. */
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react"
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance, type StyleProp, type ViewStyle } from "react-native"
import {
  CELL, fitCount, linesIn, monthInSight, monthOrder, monthRows, monthStart, rowsInSight, rowWeek, shownOf, spanKey, weekDays,
  weekRow,
} from "../lib/calendar"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { keepPlace, keptPlace } from "../lib/scrollKeep"
import { anyTime, dayKey, firstLine, hhmm, shownAt, startOfDay, type Note, type Status } from "../lib/notes"
import { clock, starFirst, type Ghost } from "../lib/plan"
import { covers, isRange, MARK_GREEN, marksOn, weekBands, type Band, type DayMark } from "../lib/marks"
import { alpha, calendarOn, statusOn, tagOn } from "../lib/themes"
import { usePhone } from "./compact"
import { Glass, Panel } from "./Glass"
import { MarkGlyph } from "./MarkGlyph"
import { MarkChip } from "./MarkSheet"
import { Icon, Phase } from "./Icon"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

export type Days = {
  /** the notes of each day (dayKey → notes in time order), already through the tag filter */
  byDay: Map<string, Note[]>
  /** a day of the shown week; Month: the day it opens at (phones: the picked day) */
  date: number
  today: number
  /** open the day in Day; with a note, at that note */
  onDay: (day: number, note?: Note) => void
  /** the later repeats of repeating notes, by day (never on today or before) */
  ghosts: Map<string, Ghost[]>
  /** open the day in Day, ready to write a note for it */
  onAdd: (day: number) => void
  /** the day marks (lib/marks): not through the tag filter, they belong to the day */
  marks: DayMark[]
  /** is the day (a dayKey) crossed off? */
  crossed: (key: string) => boolean
  /** a day's marks sheet: a new mark, or (with its id) that one to change */
  onMark: (day: number, id?: string) => void
}
type Common = Days & { /** wide: the height there is */ room: number }

/** what the page does to Month from outside (‹ ›, the calendar under the date) */
export type MonthHandle = {
  /** a month up or down. Both say which month they go to (null = nothing moves) */
  step: (n: number) => number | null
  /** bring this day in sight (nothing moves if it is) */
  toDay: (day: number) => number | null
}
export type MonthProps = Days & {
  /** phones: pick a day (its notes are listed in the panel at the bottom) */
  onPick: (day: number) => void
  /** phones: what to say for a day without notes */
  empty: string
  /** the month in sight changed (its first day): the bar names it */
  onMonth: (first: number) => void
  ctl: RefObject<MonthHandle | null>
  /** the page's margins around it */
  pad: { x: number; top: number; bottom: number }
  /** EV0-119: the filter / view the page is under (lib/scrollKeep): back on Month, at the same month, the list stands
   *  where it was left */
  keep?: string
}

/** phones: so many of a day's notes are listed, the rest is "+N more" */
const WEEK_ROWS = 5
/** Month reaches so many months back from today and ahead of it (only what is near is drawn) */
const BACK = 240, AHEAD = 60
export const hook = (o: Record<string, string | false | undefined>) => ({ dataSet: Object.fromEntries(Object.entries(o).filter(([, v]) => v)) }) as object
const TABULAR = { fontVariant: ["tabular-nums"] } as const

/** what the calendar stands on */
export function useBoxed() {
  const t = useTheme()
  return !!t.classic || t.surface === "glass"
}
/** `style`: the box's own; `plain`: what holds on the page too (its size) */
export function Box({ children, style, plain }: { children: ReactNode; style?: StyleProp<ViewStyle>; plain?: StyleProp<ViewStyle> }) {
  const t = useTheme()
  if (t.classic) return <Panel radius={26} style={[style, plain]}>{children}</Panel>
  if (t.surface === "glass") return <Glass dark={t.dark} radius={26} style={[style, plain]}>{children}</Glass>
  return <View style={plain}>{children}</View>
}
export const useCal = () => { const th = useTheme(); return useMemo(() => calendarOn(th), [th]) }
export type Cal = ReturnType<typeof calendarOn>

/** a note's mark: its status as a small moon in the status's colour, or a grey dot for a plain thought */
export function Mark({ status, size, c, star, ghost }: { status?: Status; size: number; c: Cal; /** important: a star in its place */ star?: boolean; /** a repeat to come: a pale ring */ ghost?: boolean }) {
  const th = useTheme()
  if (ghost) return <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}><View style={{ width: size - 2, height: size - 2, borderRadius: size, borderWidth: 1, borderColor: c.faint }} /></View>
  if (star) return <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}><Icon name="starOn" size={size + 1.5} sw={1.2} color={status === "done" ? c.sub : th.ink} /></View>
  if (!status) return <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}><View style={{ width: size * 0.46, height: size * 0.46, borderRadius: size, backgroundColor: c.mark }} /></View>
  const col = statusOn(status, th).moon
  // its own size beside words that are cut short: a ring that gives way reads as another kind of mark
  return <View style={{ flexShrink: 0 }}><Phase r={(size - 2) / 2} f={STATUS_PHASE[status]} color={col} ring={col} /></View>
}

/** a day's number: today on a filled circle, a picked day in a ring, empty days to come pale. With `label` (the first of
 *  a month, "1 Jan"): the words, a little stronger */
function Num({ day, size, today, picked, faint, c, label, crossed }: { day: number; size: number; today: boolean; picked?: boolean; faint: boolean; c: Cal; label?: string; /** crossed off: lighter, a thin line through the number */ crossed?: boolean }) {
  const th = useTheme()
  const { font } = useT()
  const line = crossed ? <Strike color={today ? th.bg : c.faint} /> : null
  if (label) return (
    <View {...hook({ crossed: crossed && "1" })} style={[{ height: size, borderRadius: size / 2, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: today ? 9 : 7 }, today && { backgroundColor: th.ink }]}>
      <Text numberOfLines={1} style={font(600, Math.round(size * 5.2) / 10, { color: today ? th.bg : crossed ? c.faint : faint ? c.sub : th.ink, ...TABULAR })}>{label}</Text>
      {line}
    </View>
  )
  return (
    <View {...hook({ crossed: crossed && "1" })} style={[{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center" }, today ? { backgroundColor: th.ink } : picked ? { borderWidth: 1.4, borderColor: th.ink } : null]}>
      <Text style={inter(today ? 600 : 400, Math.round(size * 5.2) / 10, { color: today ? th.bg : crossed || faint ? c.faint : c.num, ...TABULAR })}>{new Date(day).getDate()}</Text>
      {line}
    </View>
  )
}
/** the cross-off: a thin, straight line through a day's number only */
const Strike = ({ color, full }: { color: string; /** across all the words */ full?: boolean }) => <View pointerEvents="none" style={{ position: "absolute", left: full ? -2 : "18%", right: full ? -2 : "18%", top: "50%", height: 1, backgroundColor: color }} />

/** a mark's colour where it is drawn: its own (or the first green), kept readable on the surface */
export const markTint = (m: DayMark, on: { bg: string; sub: string }) => tagOn(m.color ?? MARK_GREEN, on)
/** the soft band under a mark of several days */
export const bandFill = (m: DayMark, dark: boolean) => alpha(m.color ?? MARK_GREEN, dark ? 0.3 : 0.17)

/** beside a day's number: its first one-day mark (icon and name), the others' icons only. A crossed-off day's marks are
 *  light grey */
function MarkLine({ marks, day, crossed, onMark, size = 12.5, c }: { marks: DayMark[]; day: number; crossed: boolean; onMark: (day: number, id?: string) => void; size?: number; c: Cal }) {
  const th = useTheme()
  if (!marks.length) return null
  const [first, ...rest] = marks
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1, minWidth: 0 }}>
      <Pressable onPress={() => onMark(day, first.id)} accessibilityRole="button" accessibilityLabel={first.name} {...hook({ mark: first.id })}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minWidth: 0, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <MarkGlyph icon={first.icon} size={size + 1.5} color={crossed ? c.faint : markTint(first, th)} sw={1.6} faded={crossed} />
        {!!first.name && <Text numberOfLines={1} style={cjk(500, size - 0.5, { color: crossed ? c.faint : th.ink, flexShrink: 1, minWidth: 0 })}>{first.name}</Text>}
      </Pressable>
      {rest.map((m) => (
        <Pressable key={m.id} onPress={() => onMark(day, m.id)} accessibilityRole="button" accessibilityLabel={m.name} {...hook({ mark: m.id })} style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <MarkGlyph icon={m.icon} size={size + 1.5} color={crossed ? c.faint : markTint(m, th)} sw={1.6} faded={crossed} />
        </Pressable>
      ))}
    </View>
  )
}

const web = Platform.OS === "web"
/** web: "Mark" at a day's corner, seen only under the mouse (app/_layout's CSS: data-markhover) */
function HoverMark({ day, right, top, onMark }: { day: number; right: number; top: number; onMark: (day: number) => void }) {
  const { t, font } = useT()
  const th = useTheme(), c = useCal()
  return (
    <Pressable onPress={() => onMark(day)} accessibilityRole="button" accessibilityLabel={t.marks.markDay} {...hook({ markhover: dayKey(day) })}
      style={({ pressed }) => [{ position: "absolute", right, top, zIndex: 2, height: 20, paddingHorizontal: 7, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 3, backgroundColor: alpha(th.ink, pressed ? 0.12 : 0.06) }, NO_RING]}>
      <Icon name="plus" size={10} sw={2} color={c.sub} />
      <Text style={font(500, 10.5, { color: c.sub })}>{t.marks.hover}</Text>
    </Pressable>
  )
}

/** web: a right-click on a day (an element with data-cell / data-col) opens its marks sheet */
function useRightClick(onMark: (day: number) => void) {
  const ref = useRef<any>(null) // eslint-disable-line @typescript-eslint/no-explicit-any
  const cb = useRef(onMark)
  cb.current = onMark
  useEffect(() => {
    const el = Platform.OS === "web" ? (ref.current as unknown as HTMLElement | null) : null
    if (!el?.addEventListener) return
    const on = (e: MouseEvent) => {
      const at = (e.target as HTMLElement | null)?.closest?.("[data-cell],[data-col]") as HTMLElement | null
      const k = at?.dataset.cell ?? at?.dataset.col
      const m = k?.match(/^(\d{4})-(\d{2})-(\d{2})$/)
      if (!m) return
      e.preventDefault()
      cb.current(new Date(+m[1], +m[2] - 1, +m[3]).getTime())
    }
    el.addEventListener("contextmenu", on)
    return () => el.removeEventListener("contextmenu", on)
  }, [])
  return ref
}

const letters = (lang: "en" | "zh") => { const L = dates.letters(lang); return [...L.slice(1), L[0]] }
// a note of files only shows its first file's name
export const words = (n: Note, none: string) => firstLine(n.body) || n.files?.[0]?.name || none
export const NO_GHOSTS: Ghost[] = []
/** a ghost leads to the note it comes from: its day, at that note */
export const toReal = (g: Ghost, onDay: (day: number, note?: Note) => void) => onDay(startOfDay(shownAt(g.note)), g.note)
/** the repeat mark after a note's words */
const Again = ({ size, color }: { size: number; color: string }) => <View style={{ flexShrink: 0 }}><Icon name="repeat" size={size} sw={1.7} color={color} /></View>
/** wide: the quiet "+" of an empty day to come, while the mouse is over it (web) */
const plus = (color: string) => (s: unknown) => ((s as { hovered?: boolean }).hovered ? <View pointerEvents="none" style={{ position: "absolute", right: 8, top: 9 }}><Icon name="plus" size={14} sw={1.7} color={color} /></View> : null)

// ---------------------------------------------------------------- Month

/** wide screens (phones: ui/MonthGrid, the months one under the other with roomier days) */
export function MonthView(p: MonthProps) {
  return <MonthWide {...p} />
}

/** what a scroller's place is known by: where it is, and what is told when it moves */
type Sight = { y: number; month: number; aim: number; until: number }
const sight = (): Sight => ({ y: 0, month: 0, aim: 0, until: 0 })
/** so far a move is animated; further it is a jump (nobody watches years go by) */
const NEAR = 2400

// ---- wide: one list of weeks. The weekday letters stand still, the weeks scroll under them ----
const LETTERS = 31, SPARE = 6
function MonthWide({ byDay, ghosts, date, today, onDay, onAdd, onMonth, ctl, pad, marks, crossed, onMark, keep }: MonthProps) {
  const { lang, font } = useT()
  const c = useCal()
  const [first] = useState(() => monthStart(today, -BACK)) // row 0 is its week; kept, so midnight moves nothing
  const count = useMemo(() => weekRow(first, monthStart(first, BACK + AHEAD + 1) - 1) + 1, [first])
  const [room, setRoom] = useState(0) // the height the weeks have
  const { rows, h, lines } = monthRows(room), view = rows * h
  const sc = useRef<ScrollViewInstance>(null)
  // back on Month at the month it was left at: the same week on top (EV0-119; kept in weeks, the rows' height may differ)
  const [was] = useState(() => { const k = keep != null ? keptPlace("month:wide", keep) : null; return k && k.month === monthStart(date) ? k.y : null })
  const at = useRef(sight()), top = useRef<number | null>(was) // the week at the top (with its part): kept when the height changes
  const sig = useRef(keep)
  sig.current = keep
  const [win, setWin] = useState<[number, number]>([0, -1])
  const cb = useRef({ onDay, onMonth, onAdd, onMark })
  cb.current = { onDay, onMonth, onAdd, onMark }
  const open = useCallback((d: number, n?: Note) => cb.current.onDay(d, n), [])
  const add = useCallback((d: number) => cb.current.onAdd(d), [])
  const mark = useCallback((d: number, id?: string) => cb.current.onMark(d, id), [])
  const right = useRightClick(mark)
  // the list is at `y`: draw the weeks around it, tell the month that fills most of what is seen
  const look = (y: number) => {
    at.current.y = y
    top.current = y / h
    const w = rowsInSight(y, h, view, count, SPARE)
    setWin((x) => (x[0] === w[0] && x[1] === w[1] ? x : w))
    const m = monthInSight(first, h, y, view)
    if (m !== at.current.month) { at.current.month = m; cb.current.onMonth(m) }
    if (sig.current != null && h > 0) keepPlace("month:wide", { y: y / h, sig: sig.current, month: m })
  }
  const go = (y: number, animated: boolean) => {
    const to = Math.max(0, Math.min(count * h - view, y))
    if (!animated) look(to)
    sc.current?.scrollTo({ y: to, animated })
  }
  // opening: the week of `date` is the second in sight (today's, unless another day was open). A new height: the same week on top
  const start = useRef<{ x: number; y: number } | null>(null)
  if (room > 0 && !start.current) start.current = { x: 0, y: was != null ? was * h : Math.max(0, (weekRow(first, date) - 1) * h) }
  useLayoutEffect(() => {
    if (room > 0) go((top.current ?? weekRow(first, date) - 1) * h, false)
  }, [h, room > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ctl, () => ({
    step: (n) => {
      const a = at.current, m = monthStart(Date.now() < a.until ? a.aim : a.month, n) // while one move runs, the next counts from where it goes
      if (m < first || m > monthStart(first, BACK + AHEAD)) return null
      a.aim = m
      a.until = Date.now() + 700
      go(weekRow(first, m) * h, true)
      return m
    },
    toDay: (day) => {
      const y = weekRow(first, day) * h
      if (y >= at.current.y && y + h <= at.current.y + view) return null
      go(y - h, Math.abs(y - h - at.current.y) < NEAR)
      return monthStart(day)
    },
  }))
  const weeks: ReactNode[] = []
  for (let i = win[0]; i <= win[1]; i++) weeks.push(<WeekRow key={i} week={rowWeek(first, i)} top={i * h} h={h} lines={lines} byDay={byDay} ghosts={ghosts} today={today} onDay={open} onAdd={add} marks={marks} crossed={crossed} onMark={mark} />)
  return (
    <View style={{ flex: 1, paddingHorizontal: pad.x, paddingTop: pad.top, paddingBottom: pad.bottom }}>
      <Box style={{ paddingTop: 10, paddingBottom: 14, paddingHorizontal: 14 }} plain={{ flex: 1 }}>
        <View ref={right} {...hook({ month: "1" })} style={{ flex: 1 }}>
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
/** a band of several days: so high, one lane under the other */
const BAND = 21
const WeekRow = memo(function WeekRow({ week, top, h, lines, byDay, ghosts, today, onDay, onAdd, marks, crossed, onMark }: { week: number; top: number; h: number; lines: number; byDay: Map<string, Note[]>; ghosts: Map<string, Ghost[]>; today: number; onDay: (day: number, note?: Note) => void; onAdd: (day: number) => void
  marks: DayMark[]; crossed: (key: string) => boolean; onMark: (day: number, id?: string) => void }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const days = useMemo(() => weekDays(week), [week])
  const { bands, lanes } = useMemo(() => weekBands(marks, days.map(dayKey)), [marks, days])
  const cells = useMemo(() => days.map((day) => {
    const key = dayKey(day), list = byDay.get(key), count = list?.length ?? 0, later = ghosts.get(key) ?? NO_GHOSTS
    const { shown, more } = shownOf(count + later.length, lines - lanes), real = Math.min(count, shown)
    // an empty day to come: its number is pale, and a tap opens it ready to write
    return { day, key, first: new Date(day).getDate() === 1, idle: day > today && !count && !later.length && !marks.some((m) => covers(m, key)), count, top: real ? monthOrder(list!).slice(0, real) : [], later: later.slice(0, shown - real), more,
      own: marksOn(marks, key).filter((m) => !isRange(m)), crossed: crossed(key) }
  }), [days, byDay, ghosts, today, lines, lanes, marks, crossed])
  const todayKey = dayKey(today)
  return (
    <View {...hook({ weekrow: dayKey(week) })} style={{ position: "absolute", left: 0, right: 0, top, height: h, flexDirection: "row" }}>
      {cells.map((d, ci) => {
        const now = d.key === todayKey
        return (
          <View key={d.key} {...hook({ cell: d.key, today: now && "1", first: d.first && "1", future: d.idle && "1", crossedday: d.crossed && "1" })}
            style={{ flex: 1, minWidth: 0, height: h, overflow: "hidden", borderTopWidth: 1, borderTopColor: th.hair, borderLeftWidth: ci ? 1 : 0, borderLeftColor: th.hair, backgroundColor: now ? c.tint : undefined }}>
            {/* the whole cell opens the day; the notes lie on top of it, each a button of its own. A long press (web: a
                right-click, or "Mark" under the mouse) opens the day's marks */}
            <Pressable onPress={() => (d.idle ? onAdd(d.day) : onDay(d.day))} onLongPress={() => onMark(d.day)} delayLongPress={450} accessibilityRole="button" accessibilityLabel={d.idle ? `${new Date(d.day).getDate()}: ${t.addForDay}` : t.dayNotes(new Date(d.day).getDate(), d.count)} {...hook({ day: d.key })}
              style={({ pressed }) => [StyleSheet.absoluteFill, pressed && { backgroundColor: alpha(th.ink, 0.05) }, NO_RING]}>
              {d.idle ? plus(c.sub) : null}
            </Pressable>
            {web && <HoverMark day={d.day} right={d.idle ? 26 : 6} top={6} onMark={onMark} />}
            <View pointerEvents="box-none" style={{ paddingTop: CELL.top, paddingHorizontal: 8 }}>
              <View pointerEvents="box-none" {...hook({ markhead: "1" })} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: -2, marginBottom: CELL.gap, height: CELL.number }}>
                <View pointerEvents="none"><Num day={d.day} size={CELL.number} today={now} faint={d.idle} c={c} crossed={d.crossed} label={d.first ? dates.dayMonth(lang, d.day) : undefined} /></View>
                <MarkLine marks={d.own} day={d.day} crossed={d.crossed} onMark={onMark} c={c} />
              </View>
              {lanes > 0 && <View pointerEvents="none" style={{ height: lanes * BAND }} />}
              {d.top.map((n) => (
                <Pressable key={n.id} onPress={() => onDay(d.day, n)} accessibilityRole="button" {...hook({ calnote: n.id })}
                  style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, height: CELL.line, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  <Mark status={n.status} size={11} c={c} star={n.star} />
                  {n.timed && <Text style={inter(400, 11, { color: c.sub, ...TABULAR })}>{hhmm(shownAt(n))}</Text>}
                  <Text numberOfLines={1} style={cjk(n.star ? 500 : 400, 12.5, { color: n.status === "done" ? c.sub : th.ink, lineHeight: 18, flexShrink: 1, minWidth: 0 })}>{words(n, t.untitled)}</Text>
                  {n.repeat && <Again size={11.5} color={c.sub} />}
                </Pressable>
              ))}
              {d.later.map((g) => (
                <Pressable key={g.key} onPress={() => toReal(g, onDay)} accessibilityRole="button" accessibilityLabel={`${words(g.note, t.untitled)}, ${t.repeats}`} {...hook({ ghost: g.key })}
                  style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, height: CELL.line, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  <Mark size={11} c={c} ghost />
                  {g.note.timed && <Text style={inter(400, 11, { color: c.faint, ...TABULAR })}>{hhmm(g.at)}</Text>}
                  <Text numberOfLines={1} style={cjk(400, 12.5, { color: c.faint, lineHeight: 18, flexShrink: 1, minWidth: 0 })}>{words(g.note, t.untitled)}</Text>
                  <Again size={11.5} color={c.faint} />
                </Pressable>
              ))}
              {d.more > 0 && <View pointerEvents="none" {...hook({ more: d.key })}><Text numberOfLines={1} style={font(400, 11.5, { color: c.sub, lineHeight: 15, paddingLeft: 17, paddingTop: 1 })}>{t.nMore(d.more)}</Text></View>}
            </View>
          </View>
        )
      })}
      {/* the bands of marks over several days, across the cells (a tap changes the mark) */}
      {bands.map((b) => (
        <Pressable key={`${b.mark.id}-${b.start}`} onPress={() => onMark(days[b.start], b.mark.id)} accessibilityRole="button" accessibilityLabel={b.mark.name} {...hook({ band: b.mark.id })}
          style={({ pressed }) => [{ position: "absolute", top: CELL.top + CELL.number + CELL.gap + b.lane * BAND, height: BAND - 3, left: `${(b.start / 7) * 100}%`, width: `${((b.end - b.start + 1) / 7) * 100}%`,
            paddingLeft: b.head ? 6 : 0, paddingRight: b.tail ? 6 : 0, opacity: pressed ? 0.6 : 1 }, NO_RING]}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 5, paddingLeft: 7, backgroundColor: bandFill(b.mark, th.dark), borderTopLeftRadius: b.head ? 9 : 0, borderBottomLeftRadius: b.head ? 9 : 0, borderTopRightRadius: b.tail ? 9 : 0, borderBottomRightRadius: b.tail ? 9 : 0, overflow: "hidden" }}>
            <MarkGlyph icon={b.mark.icon} size={13} color={markTint(b.mark, th)} sw={1.6} />
            {!!b.mark.name && <Text numberOfLines={1} style={cjk(500, 11.5, { color: th.ink, flexShrink: 1, minWidth: 0 })}>{b.mark.name}</Text>}
          </View>
        </Pressable>
      ))}
    </View>
  )
})

/** a day's marks as pills, and a "+" for one more (phones: the day panel in Month; Day's header) */
export const DayMarksRow = memo(function DayMarksRow({ marks, day, crossed, onMark, plus = true }: { marks: DayMark[]; day: number; crossed: boolean; onMark: (day: number, id?: string) => void; plus?: boolean }) {
  const { t } = useT()
  const th = useTheme()
  const c = useCal()
  const on = useMemo(() => marksOn(marks, dayKey(day)), [marks, day])
  if (!on.length && !plus) return null
  return (
    <View {...hook({ daymarks: dayKey(day) })} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingTop: 2, paddingBottom: 8 }}>
      {on.map((m) => <MarkChip key={m.id} mark={m} faded={crossed} onPress={() => onMark(day, m.id)} />)}
      {plus && (
        <Pressable onPress={() => onMark(day)} accessibilityRole="button" accessibilityLabel={t.marks.add} {...hook({ markadd: dayKey(day) })}
          style={({ pressed }) => [{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderStyle: "dashed", borderColor: alpha(th.ink, 0.35), alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Icon name="plus" size={14} sw={1.7} color={c.sub} />
        </Pressable>
      )}
    </View>
  )
})

/** phones: one note in a day's list: its mark, its time, its first line */
function ListRow({ note: n, onPress, c }: { note: Note; onPress: () => void; c: Cal }) {
  const { t } = useT()
  const th = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" {...hook({ calnote: n.id })}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 9, minHeight: 41, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Mark status={n.status} size={12} c={c} star={n.star} />
      <Text style={inter(400, 11.5, { color: c.sub, width: 35, ...TABULAR })}>{clock(n)}</Text>
      <Text numberOfLines={1} style={cjk(n.star ? 500 : 400, 14.5, { color: n.status === "done" ? c.sub : th.ink, lineHeight: 21, flexShrink: 1, minWidth: 0 })}>{words(n, t.untitled)}</Text>
      {n.repeat && <Again size={13} color={c.sub} />}
    </Pressable>
  )
}
/** phones: a repeat to come in a day's list, lighter than a note; a tap leads to the note it comes from */
function GhostRow({ ghost: g, onPress, c }: { ghost: Ghost; onPress: () => void; c: Cal }) {
  const { t } = useT()
  const th = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${words(g.note, t.untitled)}, ${t.repeats}`} {...hook({ ghost: g.key })}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 9, minHeight: 41, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Mark size={12} c={c} ghost />
      <Text style={inter(400, 11.5, { color: c.faint, width: 35, ...TABULAR })}>{g.note.timed ? hhmm(g.at) : "—"}</Text>
      <Text numberOfLines={1} style={cjk(400, 14.5, { color: c.faint, lineHeight: 21, flexShrink: 1, minWidth: 0 })}>{words(g.note, t.untitled)}</Text>
      <Again size={13} color={c.faint} />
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
const ITEM = { one: 49, two: 66, more: 26, head: 55, pad: 10, mark: 22 } as const
function WeekColumns({ byDay, ghosts, date, today, room, onDay, onAdd, marks, crossed, onMark }: Common) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const key = spanKey("week", date)
  const days = useMemo(() => weekDays(date), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const [w, setW] = useState(0) // the grid's width: how long a line of words is
  const col = w > 0 ? w / 7 - 2 * ITEM.pad - 1 : 0
  // each day's notes as far as its column holds them, once
  // the bands of several days' marks first, each on its lane across the week, then each day's own marks
  const { bands, lanes } = useMemo(() => weekBands(marks, days.map(dayKey)), [marks, days])
  const cols = useMemo(() => days.map((day, ci) => {
    const key = dayKey(day), list = starFirst(byDay.get(key) ?? []), later = ghosts.get(key) ?? NO_GHOSTS
    const max = Math.ceil(room / ITEM.one) + 1 // more than these never fit
    const first = list.slice(0, max), next = later.slice(0, Math.max(0, max - first.length))
    const lane: (Band | null)[] = Array.from({ length: lanes }, (_, l) => bands.find((b) => b.lane === l && b.start <= ci && b.end >= ci) ?? null)
    const own = [...lane, ...marksOn(marks, key).filter((m) => !isRange(m))]
    const n = fitCount([...first, ...next.map((g) => g.note)].map((x) => (col > 0 && linesIn(words(x, ""), col, 12.5) === 1 ? ITEM.one : ITEM.two)), room - ITEM.head - own.length * ITEM.mark, ITEM.more)
    const real = Math.min(n, first.length)
    // an empty day to come: pale, and it opens ready to write
    return { day, key, idle: day > today && !list.length && !later.length && !own.length, count: list.length, shown: first.slice(0, real), later: next.slice(0, n - real), more: list.length + later.length - n, own, crossed: crossed(key) }
  }), [days, today, byDay, ghosts, room, col, marks, crossed, bands, lanes])
  const right = useRightClick(onMark)
  const todayKey = dayKey(today)
  return (
    <View ref={right} {...hook({ week: dayKey(days[0]) })} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: "row", height: room }}>
      {cols.map((d, i) => {
        const now = d.key === todayKey
        return (
          <View key={d.key} {...hook({ col: d.key, today: now && "1", future: d.idle && "1", crossedday: d.crossed && "1" })}
            style={{ flex: 1, minWidth: 0, overflow: "hidden", paddingHorizontal: ITEM.pad, paddingTop: 10, borderLeftWidth: i ? 1 : 0, borderLeftColor: th.hair, backgroundColor: now ? c.tint : undefined }}>
            <Pressable onPress={() => (d.idle ? onAdd(d.day) : onDay(d.day))} onLongPress={() => onMark(d.day)} delayLongPress={450} accessibilityRole="button" accessibilityLabel={t.openDay(`${dates.dayFull(lang, d.day, now)}, ${t.nNotes(d.count)}`)} {...hook({ day: d.key })}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 7, paddingBottom: 10, marginBottom: d.own.length ? 6 : 8, borderBottomWidth: 1, borderBottomColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text numberOfLines={1} style={font(500, 11, { color: d.idle ? c.faint : c.sub, letterSpacing: 0.3, textTransform: "uppercase" })}>{dates.weekdayShort(lang, d.day)}</Text>
              <Num day={d.day} size={26} today={now} faint={d.idle} c={c} crossed={d.crossed} />
            </Pressable>
            {web && <HoverMark day={d.day} right={ITEM.pad - 4} top={12} onMark={onMark} />}
            {d.own.map((m, i) => (m == null ? <View key={`lane${i}`} style={{ height: ITEM.mark }} />
              : "lane" in m ? <WeekMark key={m.mark.id} mark={m.mark} band={m} day={d.day} crossed={d.crossed} onMark={onMark} c={c} named={m.start === days.indexOf(d.day) || false} />
              : <WeekMark key={m.id} mark={m} day={d.day} crossed={d.crossed} onMark={onMark} c={c} named />))}
            {d.shown.map((n) => (
              <Pressable key={n.id} onPress={() => onDay(d.day, n)} accessibilityRole="button" {...hook({ calnote: n.id })}
                style={({ pressed }) => [{ paddingTop: 6, paddingBottom: 7, borderBottomWidth: 1, borderBottomColor: alpha(th.ink, th.dark ? 0.09 : 0.06), opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 16 }}>
                  <Mark status={n.status} size={11} c={c} star={n.star} />
                  <Text numberOfLines={1} style={(anyTime(n) ? font : inter)(400, 11, { color: c.sub, flexShrink: 1, ...TABULAR })}>{anyTime(n) ? t.anyTime : hhmm(shownAt(n))}</Text>
                  {n.repeat && <Again size={11.5} color={c.sub} />}
                </View>
                <Text numberOfLines={2} style={cjk(n.star ? 500 : 400, 12.5, { color: n.status === "done" ? c.sub : th.ink, lineHeight: 17, marginTop: 2 })}>{words(n, t.untitled)}</Text>
              </Pressable>
            ))}
            {d.later.map((g) => (
              <Pressable key={g.key} onPress={() => toReal(g, onDay)} accessibilityRole="button" accessibilityLabel={`${words(g.note, t.untitled)}, ${t.repeats}`} {...hook({ ghost: g.key })}
                style={({ pressed }) => [{ paddingTop: 6, paddingBottom: 7, borderBottomWidth: 1, borderBottomColor: alpha(th.ink, th.dark ? 0.09 : 0.06), opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 16 }}>
                  <Mark size={11} c={c} ghost />
                  <Text numberOfLines={1} style={(g.note.timed ? inter : font)(400, 11, { color: c.faint, flexShrink: 1, ...TABULAR })}>{g.note.timed ? hhmm(g.at) : t.anyTime}</Text>
                  <Again size={11.5} color={c.faint} />
                </View>
                <Text numberOfLines={2} style={cjk(400, 12.5, { color: c.faint, lineHeight: 17, marginTop: 2 })}>{words(g.note, t.untitled)}</Text>
              </Pressable>
            ))}
            {/* an empty day to come: the rest of its column opens it ready to write (a quiet "+" under the mouse) */}
            {d.idle && <Pressable onPress={() => onAdd(d.day)} accessibilityRole="button" accessibilityLabel={t.addForDay} {...hook({ coladd: d.key })} style={[{ flex: 1, marginHorizontal: -ITEM.pad }, NO_RING]}>{plus(c.sub)}</Pressable>}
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

/** Week's column: a mark under the day's head, its icon and name; several days' marks on their soft band, rounded where
 *  they begin and end */
function WeekMark({ mark: m, band: b, day, crossed, onMark, c, named }: { mark: DayMark; band?: Band; day: number; crossed: boolean; onMark: (day: number, id?: string) => void; c: Cal; /** its name (a band: on its first day in the week) */ named: boolean }) {
  const th = useTheme()
  const band = !!b, i = weekDays(day).findIndex((x) => dayKey(x) === dayKey(day))
  const head = !!b && b.head && b.start === i, tail = !!b && b.tail && b.end === i
  return (
    <Pressable onPress={() => onMark(day, m.id)} accessibilityRole="button" accessibilityLabel={m.name} {...hook({ mark: m.id })}
      style={({ pressed }) => [{ height: ITEM.mark - 3, marginBottom: 3, flexDirection: "row", alignItems: "center", gap: 5, opacity: pressed ? 0.5 : 1 },
        band && { marginLeft: head ? 0 : -ITEM.pad - 1, marginRight: tail ? 0 : -ITEM.pad, paddingLeft: head ? 6 : ITEM.pad + 1, backgroundColor: bandFill(m, th.dark), borderTopLeftRadius: head ? 9 : 0, borderBottomLeftRadius: head ? 9 : 0, borderTopRightRadius: tail ? 9 : 0, borderBottomRightRadius: tail ? 9 : 0 }, NO_RING]}>
      {named && <MarkGlyph icon={m.icon} size={13.5} color={crossed && !band ? c.faint : markTint(m, th)} sw={1.6} faded={crossed && !band} />}
      {named && <Text numberOfLines={1} style={cjk(500, 11.5, { color: crossed && !band ? c.faint : th.ink, flexShrink: 1, minWidth: 0 })}>{m.name}</Text>}
    </Pressable>
  )
}

function WeekPhone(p: Common) {
  return <Box style={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8 }}><WeekList {...p} /></Box>
}

function WeekList({ byDay, ghosts, date, today, onDay, marks, crossed, onMark }: Common) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const boxed = useBoxed()
  const key = spanKey("week", date)
  const days = useMemo(() => weekDays(date), [key]) // eslint-disable-line react-hooks/exhaustive-deps
  const todayKey = dayKey(today)
  return (
    <View {...hook({ week: dayKey(days[0]) })} style={{ paddingHorizontal: boxed ? 0 : 10 }}>
      {days.map((day) => {
        const k = dayKey(day), now = k === todayKey
        const got = byDay.get(k), list = got && starFirst(got), later = ghosts.get(k) ?? NO_GHOSTS
        const future = day > today && !list && !later.length // an empty day to come: pale
        const { shown, more } = shownOf(list?.length ?? 0, WEEK_ROWS)
        const label = dates.dayInWeek(lang, day, now), x = crossed(k), own = marksOn(marks, k)
        return (
          <View key={k} {...hook({ col: k, today: now && "1", future: future && "1", crossedday: x && "1" })}>
            <Pressable onPress={() => onDay(day)} onLongPress={() => onMark(day)} delayLongPress={450} accessibilityRole="button" accessibilityLabel={t.openDay(dates.dayFull(lang, day, now))} {...hook({ day: k })}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 42, paddingTop: 6, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <View {...hook({ crossed: x && "1" })}>
                <Text numberOfLines={1} style={font(500, 14, { color: future || x ? c.faint : th.ink })}>{label}</Text>
                {x && <Strike color={c.faint} full />}
              </View>
              {!future && <Text style={font(400, 12, { color: c.sub, marginLeft: 8, marginTop: 1 })}>{t.nNotes(list?.length ?? 0)}</Text>}
              {own.length > 0 && <View style={{ flex: 1, flexDirection: "row", justifyContent: "flex-end", marginLeft: 10 }}><MarkLine marks={own} day={day} crossed={x} onMark={onMark} size={13} c={c} /></View>}
            </Pressable>
            {list?.slice(0, shown).map((n) => <ListRow key={n.id} note={n} onPress={() => onDay(day, n)} c={c} />)}
            {more > 0 && <MoreRow n={more} id={k} onPress={() => onDay(day)} c={c} />}
            {later.map((g) => <GhostRow key={g.key} ghost={g} onPress={() => toReal(g, onDay)} c={c} />)}
          </View>
        )
      })}
    </View>
  )
}
