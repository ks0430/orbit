/** Phones, Month: one month that fills the screen (5 or 6 weeks share the height). No lines between the days, only a faint
 *  one between the weeks. Each day: its number (today on a filled circle, days gone by grey, the days of other months
 *  left blank), a mark of one day as its small icon beside the number, a mark of several days as one soft bar across its
 *  days with its name, then the first words of up to two notes (fading out at the right) and "+N". A tap on a day opens
 *  a sheet with that day: its marks, its notes, "Add a note for this day" and the full day. A swipe to the side changes
 *  the month (the page does it: app/index), so do ‹ › under the title. */
import { useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { monthOrder, monthStart, monthWeeks } from "../lib/calendar"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { covers, isRange, marksOn, weekBands, type DayMark } from "../lib/marks"
import { dayKey, hhmm, type Note } from "../lib/notes"
import { clock, type Ghost } from "../lib/plan"
import { alpha, sheetTone, statusOn } from "../lib/themes"
import { bandFill, Box, DayMarksRow, hook, markTint, NO_GHOSTS, toReal, useBoxed, useCal, words, type MonthProps } from "./CalendarViews"
import { Enter } from "./Enter"
import { Icon, Phase } from "./Icon"
import { MarkGlyph } from "./MarkGlyph"
import { Sheet } from "./Sheet"
import { OnTone, useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

const web = Platform.OS === "web"
const LETTERS = 22
/** a day's number (its circle), the bars of marks of several days (one lane each), a line of words */
const NUM = 22, NUM_TOP = 4, BAR = 14, LINE = 12, MAX_LINES = 2
const TABULAR = { fontVariant: ["tabular-nums"] } as const
/** a line of words cut at the cell's edge, no "…" (web: on one line, faded out by the page's CSS on data-fade; the apps
 *  clip it) */
const CLIP = web ? {} : ({ numberOfLines: 1, ellipsizeMode: "clip" } as const)
const NOWRAP = web ? ({ whiteSpace: "nowrap" } as object) : null

export function MonthGrid({ byDay, ghosts, date, today, onDay, onAdd, onPick, onMonth, ctl, pad, marks, crossed, onMark, empty }: MonthProps) {
  const { lang, font } = useT()
  const c = useCal()
  const boxed = useBoxed()
  const bottom = useSafeAreaInsets().bottom
  const [month, setMonth] = useState(() => monthStart(date))
  const [dir, setDir] = useState(0)
  const [H, setH] = useState(0)
  const [open, setOpen] = useState<number | null>(null) // the day whose sheet is open
  const stepped = useRef(0) // a swipe also lifts the finger on a day: that is no tap
  const show = (m: number, d: number) => { if (m === month) return; setDir(d); setMonth(m); onMonth(m) }
  useImperativeHandle(ctl, () => ({
    step: (n) => { stepped.current = Date.now(); show(monthStart(month, n), Math.sign(n)) },
    toDay: (day) => show(monthStart(day), Math.sign(monthStart(day) - month)),
  }))
  const weeks = useMemo(() => monthWeeks(month), [month])
  const rowH = H > 0 ? H / weeks.length : 0
  const tap = (d: number) => {
    if (Date.now() - stepped.current < 400) return
    onPick(d)
    setOpen(d)
  }
  const L = dates.letters(lang), letters = [...L.slice(1), L[0]]
  return (
    <View style={{ flex: 1, paddingHorizontal: boxed ? pad.x : 2, paddingTop: boxed ? pad.top : 0, paddingBottom: (boxed ? pad.bottom : 4) + bottom }}>
      <Box style={{ paddingHorizontal: 2, paddingTop: 2, paddingBottom: 4 }} plain={{ flex: 1 }}>
        <View {...hook({ month: "1", monthgrid: dayKey(month) })} style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", height: LETTERS }}>
            {letters.map((x, i) => <Text key={i} style={font(500, 10.5, { color: c.sub, flex: 1, textAlign: "center", lineHeight: LETTERS })}>{x}</Text>)}
          </View>
          <View style={{ flex: 1, overflow: "hidden" }} onLayout={(e) => setH(Math.floor(e.nativeEvent.layout.height))}>
            {rowH > 0 && (
              <Enter key={month} dx={25 * dir} duration={dir ? 240 : 160} layer={false} style={{ flex: 1 }}>
                {weeks.map((row) => <Week key={row[0]} row={row} month={month} h={rowH} byDay={byDay} ghosts={ghosts} today={today} marks={marks} crossed={crossed} onTap={tap} onMark={onMark} />)}
              </Enter>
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

/** one week: a faint line on top, seven days, the bars of the marks of several days across them */
function Week({ row, month, h, byDay, ghosts, today, marks, crossed, onTap, onMark }: { row: number[]; month: number; h: number; byDay: Map<string, Note[]>; ghosts: Map<string, Ghost[]>; today: number
  marks: DayMark[]; crossed: (key: string) => boolean; onTap: (day: number) => void; onMark: (day: number, id?: string) => void }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const keys = useMemo(() => row.map((d) => (monthStart(d) === month ? dayKey(d) : "")), [row, month])
  const { bands, lanes } = useMemo(() => weekBands(marks, keys), [marks, keys])
  const todayKey = dayKey(today)
  const room = h - NUM_TOP - NUM - 3 - lanes * BAR
  const fit = Math.max(0, Math.floor(room / LINE))
  return (
    <View {...hook({ gridweek: dayKey(row[0]) })} style={{ height: h, flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth * 1.5, borderTopColor: alpha(th.ink, th.dark ? 0.12 : 0.08) }}>
      {row.map((day, ci) => {
        const key = keys[ci]
        if (!key) return <View key={ci} style={{ flex: 1 }} />
        const list = byDay.get(key) ?? [], later = ghosts.get(key) ?? NO_GHOSTS
        const all = list.length + later.length
        // two lines of words at most; with more, the last line that fits says "+N"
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
                <Text style={inter(now ? 600 : 400, 12, { color: now ? th.bg : past ? c.faint : th.ink, ...TABULAR })}>{new Date(day).getDate()}</Text>
              </View>
              {own.length > 0 && (
                <View pointerEvents="none" {...hook({ mark: own[0].id })} style={{ position: "absolute", top: NUM_TOP - 3, left: "50%", marginLeft: NUM / 2 - 3 }}>
                  <MarkGlyph icon={own[0].icon} size={11} color={markTint(own[0], th)} sw={1.8} />
                </View>
              )}
            </View>
            <View style={{ height: lanes * BAR + 3 }} />
            {real.map((n) => (
              <View key={n.id} {...hook({ calnote: n.id, fade: "1" })} style={{ height: LINE, paddingHorizontal: 3, overflow: "hidden" }}>
                <Text {...CLIP} style={[cjk(n.star ? 500 : 400, 9, { color: n.status === "done" ? c.sub : th.ink, lineHeight: LINE }), NOWRAP]}>{words(n, t.untitled)}</Text>
              </View>
            ))}
            {ghost.map((g) => (
              <View key={g.key} {...hook({ ghost: g.key, fade: "1" })} style={{ height: LINE, paddingHorizontal: 3, overflow: "hidden" }}>
                <Text {...CLIP} style={[cjk(400, 9, { color: c.faint, lineHeight: LINE }), NOWRAP]}>{words(g.note, t.untitled)}</Text>
              </View>
            ))}
            {more > 0 && <Text {...hook({ more: key })} numberOfLines={1} style={font(500, 9, { color: c.sub, lineHeight: LINE, paddingHorizontal: 3 })}>+{more}</Text>}
          </Pressable>
        )
      })}
      {bands.map((b) => (
        <View key={`${b.mark.id}-${b.start}`} pointerEvents="none" {...hook({ band: b.mark.id })}
          style={{ position: "absolute", top: NUM_TOP + NUM + 1 + b.lane * BAR, height: BAR - 2, left: `${(b.start / 7) * 100}%`, width: `${((b.end - b.start + 1) / 7) * 100}%`, paddingLeft: b.head ? 3 : 0, paddingRight: b.tail ? 3 : 0 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 3, paddingLeft: 4, overflow: "hidden", backgroundColor: bandFill(b.mark, th.dark),
            borderTopLeftRadius: b.head ? 6 : 0, borderBottomLeftRadius: b.head ? 6 : 0, borderTopRightRadius: b.tail ? 6 : 0, borderBottomRightRadius: b.tail ? 6 : 0 }}>
            {(b.head || b.start === 0) && <>
              <MarkGlyph icon={b.mark.icon} size={9} color={markTint(b.mark, th)} sw={2} />
              {!!b.mark.name && <Text numberOfLines={1} ellipsizeMode="clip" style={cjk(500, 8.5, { color: markTint(b.mark, th), lineHeight: 11, flexShrink: 1, minWidth: 0 })}>{b.mark.name}</Text>}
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
