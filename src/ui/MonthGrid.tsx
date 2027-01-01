/** Phones, Month: the months one under the other in one list that scrolls (as on wide screens), each its title ("January
 *  2027") and its weeks; only the months near what is in sight are drawn. It opens at the month of the picked day (today),
 *  the weekday letters stay above the list, the bar names the month that fills most of what is seen, ‹ › scroll a month
 *  and the today icon scrolls back. No lines between the days, only a faint one between the weeks. Each day (about
 *  116pt high): its number (today on a filled circle, days gone by grey, the days of other months left blank), a mark of
 *  one day as its small icon beside the number, a mark of several days as one soft bar across its days with its name,
 *  then the first words of up to three notes (fading out at the right) and "+N". A tap on a day opens a sheet with that
 *  day: its marks, its notes, "Add a note for this day" and the full day. */
import { memo, useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { blockInSight, blocksInSight, monthOrder, monthStart, monthsApart, monthTops, monthWeeks, weekStart } from "../lib/calendar"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { keepPlace, keptPlace } from "../lib/scrollKeep"
import { STATUS_PHASE } from "../lib/moon"
import { covers, isRange, marksOn, weekBands, type DayMark } from "../lib/marks"
import { dayKey, hhmm, type Note } from "../lib/notes"
import { clock, type Ghost } from "../lib/plan"
import { alpha, sheetTone, statusOn } from "../lib/themes"
import { bandFill, Box, DayMarksRow, hook, markTint, NO_GHOSTS, toReal, useBoxed, useCal, words, type MonthProps } from "./CalendarViews"
import { Icon, Phase } from "./Icon"
import { MarkGlyph } from "./MarkGlyph"
import { Sheet } from "./Sheet"
import { OnTone, useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

const web = Platform.OS === "web"
const LETTERS = 22
/** a day's number (its circle), the bars of marks of several days (one lane each), a line of words, "+N" */
const NUM = 24, NUM_TOP = 5, BAR = 15, LINE = 14, MORE = 13, MAX_LINES = 3
/** a week's row, a month's title above its weeks, the room after its last week */
const ROW = 116, TITLE = 38, GAP = 6
const SIZE = { title: TITLE, row: ROW, gap: GAP }
/** the list reaches so many months back from today and ahead of it (only what is near is drawn) */
const BACK = 240, AHEAD = 60
/** so far a move is animated; further it is a jump */
const NEAR = 2400
const TABULAR = { fontVariant: ["tabular-nums"] } as const
/** a line of words cut at the cell's edge, no "…" (web: on one line, faded out by the page's CSS on data-fade; the apps
 *  clip it) */
const CLIP = web ? {} : ({ numberOfLines: 1, ellipsizeMode: "clip" } as const)
const NOWRAP = web ? ({ whiteSpace: "nowrap" } as object) : null
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export function MonthGrid({ byDay, ghosts, date, today, onDay, onAdd, onPick, onMonth, ctl, pad, marks, crossed, onMark, empty, keep }: MonthProps) {
  const { lang, font } = useT()
  const c = useCal()
  const boxed = useBoxed()
  const bottom = useSafeAreaInsets().bottom
  const [first] = useState(() => monthStart(today, -BACK)) // block 0 is its month; kept, so midnight moves nothing
  const tops = useMemo(() => monthTops(first, BACK + AHEAD + 1, SIZE), [first])
  const [view, setView] = useState(0) // the height the list has
  const [open, setOpen] = useState<number | null>(null) // the day whose sheet is open
  const sc = useRef<ScrollViewInstance>(null)
  const at = useRef({ y: 0, month: 0, aim: 0, until: 0 })
  // back on Month at the month it was left at: the list stands where it was (EV0-119; the rows have fixed heights)
  const [was] = useState(() => { const k = keep != null ? keptPlace("month:phone", keep) : null; return k && k.month === monthStart(date) ? k.y : null })
  const sig = useRef(keep)
  sig.current = keep
  const [win, setWin] = useState<[number, number]>([0, -1])
  const cb = useRef({ onPick, onMonth, onMark })
  cb.current = { onPick, onMonth, onMark }
  const tap = useCallback((d: number) => { cb.current.onPick(d); setOpen(d) }, [])
  const mark = useCallback((d: number, id?: string) => cb.current.onMark(d, id), [])
  const blockOf = (day: number) => Math.max(0, Math.min(tops.length - 2, monthsApart(first, day)))
  // the top of the week of `day` in the list
  const weekTop = (day: number) => tops[blockOf(day)] + TITLE + Math.round((weekStart(day) - weekStart(monthStart(day))) / WEEK_MS) * ROW
  // where the list stands so `day` is in sight: its month's title on top, unless its week would be below the fold
  const placeOf = (day: number, h: number) => {
    const w = weekTop(day), k = blockOf(day)
    return w + ROW > tops[k] + h ? w + ROW - h : tops[k]
  }
  // the list is at `y`: draw the months around it, tell the month that fills most of what is seen
  const look = (y: number, h = view) => {
    at.current.y = y
    const w = blocksInSight(tops, y, h, h)
    setWin((x) => (x[0] === w[0] && x[1] === w[1] ? x : w))
    const m = monthStart(first, blockInSight(tops, y, h))
    if (m !== at.current.month) { at.current.month = m; cb.current.onMonth(m) }
    if (sig.current != null) keepPlace("month:phone", { y, sig: sig.current, month: m })
  }
  const go = (y: number, animated: boolean) => {
    const to = Math.max(0, Math.min(tops[tops.length - 1] - view, y))
    if (!animated) look(to)
    sc.current?.scrollTo({ y: to, animated })
  }
  // opening: the month of `date` (the picked day, today) with its title on top
  const start = useRef<{ x: number; y: number } | null>(null)
  if (view > 0 && !start.current) start.current = { x: 0, y: was ?? placeOf(date, view) }
  useLayoutEffect(() => {
    if (view > 0) { if (at.current.month) look(at.current.y); else go(start.current!.y, false) }
  }, [view]) // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ctl, () => ({
    step: (n) => {
      const a = at.current, m = monthStart(Date.now() < a.until ? a.aim : a.month, n) // while one move runs, the next counts from where it goes
      if (m < first || m > monthStart(first, BACK + AHEAD)) return null
      a.aim = m
      a.until = Date.now() + 700
      go(tops[blockOf(m)], Math.abs(tops[blockOf(m)] - a.y) < NEAR)
      return m
    },
    toDay: (day) => {
      const y = placeOf(day, view), w = weekTop(day)
      if (w >= at.current.y && w + ROW <= at.current.y + view && monthStart(day) === at.current.month) return null // in sight already
      go(y, Math.abs(y - at.current.y) < NEAR)
      return monthStart(day)
    },
  }))
  const L = dates.letters(lang), letters = [...L.slice(1), L[0]]
  const blocks: ReactNode[] = []
  for (let k = win[0]; k <= win[1]; k++) blocks.push(<MonthBlock key={k} month={monthStart(first, k)} top={tops[k]} byDay={byDay} ghosts={ghosts} today={today} marks={marks} crossed={crossed} onTap={tap} onMark={mark} />)
  return (
    <View style={{ flex: 1, paddingHorizontal: boxed ? pad.x : 2, paddingTop: boxed ? pad.top : 0, paddingBottom: boxed ? pad.bottom + bottom : 0 }}>
      <Box style={{ paddingHorizontal: 2, paddingTop: 2, paddingBottom: 4 }} plain={{ flex: 1 }}>
        <View {...hook({ month: "1", monthgrid: "1" })} style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", height: LETTERS, borderBottomWidth: StyleSheet.hairlineWidth * 1.5, borderBottomColor: alpha(c.sub, 0.25) }}>
            {letters.map((x, i) => <Text key={i} style={font(500, 10.5, { color: c.sub, flex: 1, textAlign: "center", lineHeight: LETTERS })}>{x}</Text>)}
          </View>
          <View style={{ flex: 1, overflow: "hidden" }} onLayout={(e) => setView(Math.floor(e.nativeEvent.layout.height))}>
            {view > 0 && (
              <ScrollView ref={sc} {...hook({ monthlist: "1" })} style={{ flex: 1 }} contentOffset={start.current ?? undefined} scrollEventThrottle={16} showsVerticalScrollIndicator={false}
                onScroll={(e) => look(e.nativeEvent.contentOffset.y)}>
                <View style={{ height: tops[tops.length - 1] + (boxed ? 0 : bottom) }}>{blocks}</View>
              </ScrollView>
            )}
          </View>
        </View>
      </Box>
      <DaySheet day={open} onClose={() => setOpen(null)} byDay={byDay} ghosts={ghosts} today={today} empty={empty} marks={marks} crossed={crossed}
        onDay={(d, n) => { setOpen(null); onDay(d, n) }} onAdd={(d) => { setOpen(null); onAdd(d) }}
        onMark={(d, id) => { setOpen(null); setTimeout(() => onMark(d, id), web ? 0 : 300) }} />
    </View>
  )
}

type BlockProps = { month: number; top: number; byDay: Map<string, Note[]>; ghosts: Map<string, Ghost[]>; today: number; marks: DayMark[]
  crossed: (key: string) => boolean; onTap: (day: number) => void; onMark: (day: number, id?: string) => void }
/** one month of the list: its title, then its weeks. Drawn once: scrolling only brings months in and takes them out */
const MonthBlock = memo(function MonthBlock({ month, top, ...p }: BlockProps) {
  const { lang, font } = useT()
  const th = useTheme(), c = useCal()
  const weeks = useMemo(() => monthWeeks(month), [month])
  return (
    <View {...hook({ monthblock: dayKey(month) })} style={{ position: "absolute", left: 0, right: 0, top }}>
      <View {...hook({ monthhead: dayKey(month) })} style={{ height: TITLE, flexDirection: "row", alignItems: "flex-end", gap: 6, paddingLeft: 8, paddingBottom: 7 }}>
        <Text style={font(600, 16, { color: th.ink, letterSpacing: lang === "zh" ? 0 : -0.3 })}>{dates.month(lang, month)}</Text>
        <Text style={inter(400, 14, { color: c.sub, ...TABULAR })}>{dates.year(lang, month)}</Text>
      </View>
      {weeks.map((row) => <Week key={row[0]} row={row} month={month} {...p} />)}
    </View>
  )
})

/** one week: a faint line on top, seven days, the bars of the marks of several days across them */
function Week({ row, month, byDay, ghosts, today, marks, crossed, onTap, onMark }: { row: number[]; month: number; byDay: Map<string, Note[]>; ghosts: Map<string, Ghost[]>; today: number
  marks: DayMark[]; crossed: (key: string) => boolean; onTap: (day: number) => void; onMark: (day: number, id?: string) => void }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const keys = useMemo(() => row.map((d) => (monthStart(d) === month ? dayKey(d) : "")), [row, month])
  const { bands, lanes } = useMemo(() => weekBands(marks, keys), [marks, keys])
  const todayKey = dayKey(today)
  const lead = keys.findIndex(Boolean) // the month's first day in this week: a bar coming from the month before is named there
  const h = ROW
  const room = h - NUM_TOP - NUM - 3 - lanes * BAR
  const fit = Math.max(0, Math.floor((room - MORE) / LINE) + 1) // the last line may be the shorter "+N"
  return (
    <View {...hook({ gridweek: dayKey(row[0]) })} style={{ height: h, flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth * 1.5, borderTopColor: alpha(th.ink, th.dark ? 0.12 : 0.08) }}>
      {row.map((day, ci) => {
        const key = keys[ci]
        if (!key) return <View key={ci} style={{ flex: 1 }} />
        const list = byDay.get(key) ?? [], later = ghosts.get(key) ?? NO_GHOSTS
        const all = list.length + later.length
        // three lines of words at most; with more, the last line that fits says "+N"
        const lines = all <= Math.min(MAX_LINES, fit) ? all : Math.max(0, Math.min(MAX_LINES, fit - 1))
        const real = monthOrder(list).slice(0, lines), ghost = later.slice(0, lines - real.length)
        const more = all - real.length - ghost.length
        const now = key === todayKey, past = day < today
        const own = marksOn(marks, key).filter((m) => !isRange(m))
        const idle = day > today && !all && !marks.some((m) => covers(m, key))
        return (
          <Pressable key={key} onPress={() => onTap(day)} onLongPress={() => onMark(day)} delayLongPress={450} accessibilityRole="button" accessibilityLabel={t.side.dayNotes(dates.dayBar(lang, day, false), list.length)}
            {...hook({ cell: key, day: key, today: now && "1", future: idle && "1", crossedday: crossed(key) && "1" })}
            style={({ pressed }) => [{ flex: 1, minWidth: 0, height: h, overflow: "hidden" }, pressed && { backgroundColor: alpha(th.ink, 0.05) }, NO_RING]}>
            <View style={{ height: NUM + NUM_TOP, paddingTop: NUM_TOP, alignItems: "center" }}>
              <View style={[{ width: NUM, height: NUM, borderRadius: NUM / 2, alignItems: "center", justifyContent: "center" }, now && { backgroundColor: th.ink }]}>
                <Text style={inter(now ? 600 : 400, 13.5, { color: now ? th.bg : past ? c.faint : th.ink, ...TABULAR })}>{new Date(day).getDate()}</Text>
              </View>
              {own.length > 0 && (
                <View pointerEvents="none" {...hook({ mark: own[0].id })} style={{ position: "absolute", top: NUM_TOP - 3, left: "50%", marginLeft: NUM / 2 - 3 }}>
                  <MarkGlyph icon={own[0].icon} size={12} color={markTint(own[0], th)} sw={1.8} />
                </View>
              )}
            </View>
            <View style={{ height: lanes * BAR + 3 }} />
            {real.map((n) => (
              <View key={n.id} {...hook({ calnote: n.id, fade: "1" })} style={{ height: LINE, paddingHorizontal: 3, overflow: "hidden" }}>
                <Text {...CLIP} style={[cjk(n.star ? 500 : 400, 11, { color: n.status === "done" ? c.sub : th.ink, lineHeight: LINE }), NOWRAP]}>{words(n, t.untitled)}</Text>
              </View>
            ))}
            {ghost.map((g) => (
              <View key={g.key} {...hook({ ghost: g.key, fade: "1" })} style={{ height: LINE, paddingHorizontal: 3, overflow: "hidden" }}>
                <Text {...CLIP} style={[cjk(400, 11, { color: c.faint, lineHeight: LINE }), NOWRAP]}>{words(g.note, t.untitled)}</Text>
              </View>
            ))}
            {more > 0 && <Text {...hook({ more: key })} numberOfLines={1} style={font(500, 10, { color: c.sub, lineHeight: MORE, paddingHorizontal: 3, marginTop: 1 })}>+{more}</Text>}
          </Pressable>
        )
      })}
      {bands.map((b) => (
        <View key={`${b.mark.id}-${b.start}`} pointerEvents="none" {...hook({ band: b.mark.id })}
          style={{ position: "absolute", top: NUM_TOP + NUM + 1 + b.lane * BAR, height: BAR - 2, left: `${(b.start / 7) * 100}%`, width: `${((b.end - b.start + 1) / 7) * 100}%`, paddingLeft: b.head ? 3 : 0, paddingRight: b.tail ? 3 : 0 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 3, paddingLeft: 4, overflow: "hidden", backgroundColor: bandFill(b.mark, th.dark),
            borderTopLeftRadius: b.head ? 6 : 0, borderBottomLeftRadius: b.head ? 6 : 0, borderTopRightRadius: b.tail ? 6 : 0, borderBottomRightRadius: b.tail ? 6 : 0 }}>
            {(b.head || b.start <= lead) && <>
              <MarkGlyph icon={b.mark.icon} size={10} color={markTint(b.mark, th)} sw={2} />
              {!!b.mark.name && <Text numberOfLines={1} ellipsizeMode="clip" style={cjk(500, 9.5, { color: markTint(b.mark, th), lineHeight: 12, flexShrink: 1, minWidth: 0 })}>{b.mark.name}</Text>}
            </>}
          </View>
        </View>
      ))}
    </View>
  )
}

/** a tap on a day: that day in a sheet ("Mon 21 Dec · 4 notes", its marks, its notes, add one, the full day) */
function DaySheet({ day, onClose, byDay, ghosts, today, empty, marks, crossed, onDay, onAdd, onMark }: { day: number | null; onClose: () => void; byDay: Map<string, Note[]>; ghosts: Map<string, Ghost[]>; today: number; empty: string
  marks: DayMark[]; crossed: (key: string) => boolean; onDay: (day: number, note?: Note) => void; onAdd: (day: number) => void; onMark: (day: number, id?: string) => void }) {
  const tone = sheetTone(useTheme())
  // the last day stays drawn while the sheet goes
  const last = useRef<number | null>(null)
  if (day != null) last.current = day
  const d = day ?? last.current
  return (
    <Sheet open={day != null} onClose={onClose}>
      {d != null && <OnTone tone={tone}><Day day={d} byDay={byDay} ghosts={ghosts} today={today} empty={empty} marks={marks} crossed={crossed} onDay={onDay} onAdd={onAdd} onMark={onMark} /></OnTone>}
    </Sheet>
  )
}

function Day({ day, byDay, ghosts, today, empty, marks, crossed, onDay, onAdd, onMark }: { day: number; byDay: Map<string, Note[]>; ghosts: Map<string, Ghost[]>; today: number; empty: string
  marks: DayMark[]; crossed: (key: string) => boolean; onDay: (day: number, note?: Note) => void; onAdd: (day: number) => void; onMark: (day: number, id?: string) => void }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const key = dayKey(day), list = useMemo(() => monthOrder(byDay.get(key) ?? []), [byDay, key]), later = ghosts.get(key) ?? NO_GHOSTS
  const isToday = key === dayKey(today)
  const row = (k: string, top: ReactNode, text: string, onPress: () => void, faint?: boolean, done?: boolean, h?: object) => (
    <Pressable key={k} onPress={onPress} accessibilityRole="button" {...h}
      style={({ pressed }) => [{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 16 }}>{top}</View>
      <Text numberOfLines={2} style={cjk(400, 15.5, { color: faint ? c.faint : done ? th.sub : th.ink, lineHeight: 22, marginTop: 2 })}>{text}</Text>
    </Pressable>
  )
  const small = (s: string, faint?: boolean) => <Text style={inter(400, 12, { color: faint ? c.faint : th.sub, ...TABULAR })}>{s}</Text>
  const status = (n: Note) => n.status ? <>
    {small("·")}
    <Phase r={4.5} f={STATUS_PHASE[n.status]} color={statusOn(n.status, th).moon} ring={statusOn(n.status, th).moon} />
    <Text style={font(400, 12, { color: th.sub })}>{t.status[n.status]}</Text>
  </> : null
  return (
    <View {...hook({ daysheet: key })}>
      <View style={{ flexDirection: "row", alignItems: "baseline", marginBottom: 10, gap: 8 }}>
        <Text numberOfLines={1} style={font(600, 21, { color: th.ink, letterSpacing: lang === "zh" ? 0 : -0.4, flexShrink: 1 })}>{dates.dayFull(lang, day, isToday)}</Text>
        <Text style={font(400, 14, { color: th.sub })}>· {t.nNotes(list.length)}</Text>
      </View>
      <DayMarksRow marks={marks} day={day} crossed={crossed(key)} onMark={onMark} />
      {list.map((n) => row(n.id, <>{n.star && <Icon name="starOn" size={11} color={th.ink} />}{small(clock(n))}{status(n)}</>, words(n, t.untitled), () => onDay(day, n), false, n.status === "done", hook({ sheetnote: n.id })))}
      {later.map((g) => row(g.key, <>{small(g.note.timed ? hhmm(g.at) : "—", true)}<Icon name="repeat" size={11} sw={1.7} color={c.faint} /></>, words(g.note, t.untitled), () => toReal(g, onDay), true, false, hook({ ghost: g.key })))}
      {!list.length && !later.length && day <= today && <Text style={font(400, 14, { color: th.sub, lineHeight: 20, paddingVertical: 10, borderTopWidth: 1, borderTopColor: th.hair })}>{empty}</Text>}
      {day >= today && (
        <Pressable onPress={() => onAdd(day)} accessibilityRole="button" {...hook({ dayadd: key })}
          style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Icon name="plus" size={15} sw={1.7} color={th.sub} />
          <Text style={font(400, 15, { color: th.sub })}>{t.addForDay}</Text>
        </Pressable>
      )}
      <Pressable onPress={() => onDay(day)} accessibilityRole="button" {...hook({ dayopen: key })}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name="spanDay" size={16} sw={1.6} color={th.sub} />
        <Text style={font(500, 15, { color: th.ink, flex: 1 })}>{t.side.openDay}</Text>
        <Icon name="chev" size={14} sw={1.8} color={th.sub} />
      </Pressable>
    </View>
  )
}
