/** Timeline · All: across every date, with no date steps. Four blocks, each left out when it is empty:
 *  Coming up (what stands after today and is not done, the nearest first, with a ring to tick it), Important (the starred
 *  ones), Open (Doing, then To do, up to today: what is past its day shows here) and Everything (the months with their
 *  counts; a month opens Month there). A row opens its note's day at that note; a long press or a right-click opens the
 *  note's options, the same as everywhere. The tag filter narrows every block (the notes come in filtered).
 *  Classic and Clear Glass put each block on a box, the other looks on the page itself with hairlines (as ui/CalendarViews).
 *  Each block shows its first rows and "Show more": thousands of notes never draw at once. */
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, View, type ViewInstance } from "react-native"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { dayKey, firstLine, hhmm, parseTags, shownAt, startOfDay, type Note } from "../lib/notes"
import { comingUp, important, monthCounts, openNotes } from "../lib/plan"
import { alpha, softBox, statusOn } from "../lib/themes"
import type { Place } from "../lib/tray"
import { Box, hook, Mark, useBoxed, useCal, type Cal } from "./CalendarViews"
import { usePhone } from "./compact"
import type { RowHandlers } from "./DayViews"
import { Icon } from "./Icon"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

const web = Platform.OS === "web"
/** so many rows a block shows at first, and more with every "Show more" */
export const ALL_ROWS = 30
const TABULAR = { fontVariant: ["tabular-nums"] } as const
type Kind = "coming" | "important" | "open"

/** web: the click that ends a long press belongs to it (it must not close the options again) */
export function eatClick() {
  if (!web) return
  const stop = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); done() }
  const done = () => window.removeEventListener("click", stop, true)
  const soon = () => setTimeout(done, 350)
  window.addEventListener("click", stop, true)
  window.addEventListener("pointerup", soon, { capture: true, once: true })
  window.addEventListener("pointercancel", soon, { capture: true, once: true })
  setTimeout(done, 8000)
}

export function AllView({ notes, today, h, onDay, onMonth, empty }: {
  /** every note there is (not the deleted ones), already through the tag filter */
  notes: Note[]
  today: number
  h: RowHandlers
  /** open the note's day in Day, at that note */
  onDay: (day: number, note: Note) => void
  /** open Month at this month (its first day) */
  onMonth: (first: number) => void
  /** what to say when there is nothing at all */
  empty: string
}) {
  const { t, lang, font } = useT()
  const th = useTheme()
  const phone = usePhone(), boxed = useBoxed()
  const coming = useMemo(() => comingUp(notes, today), [notes, today])
  const starred = useMemo(() => important(notes), [notes])
  const open = useMemo(() => openNotes(notes, today), [notes, today])
  const months = useMemo(() => monthCounts(notes), [notes])
  const act = useRef({ onDay, onMonth })
  act.current = { onDay, onMonth }
  const go = useMemo(() => (n: Note) => act.current.onDay(startOfDay(shownAt(n)), n), [])
  if (!notes.length) return <Text {...hook({ allempty: "1" })} style={cjk(400, 15.5, { color: th.sub, lineHeight: 24, paddingVertical: 11, paddingHorizontal: boxed ? 8 : 0 })}>{empty}</Text>
  return (
    <View {...hook({ all: "1" })} style={{ width: "100%", maxWidth: 760, alignSelf: "center", gap: boxed ? (phone ? 10 : 14) : phone ? 24 : 28, paddingBottom: 8 }}>
      <NoteBlock kind="coming" title={t.comingUp} notes={coming} today={today} h={h} onOpen={go} />
      <NoteBlock kind="important" title={t.important} icon="starOn" notes={starred} today={today} h={h} onOpen={go} />
      <NoteBlock kind="open" title={t.open} notes={open} today={today} h={h} onOpen={go} />
      <Block kind="everything" title={t.everything} count={notes.length} rows={months.length}>
        {(shown) => months.slice(0, shown).map((m) => {
          const label = dates.monthYear(lang, m.month)
          return (
            <Pressable key={m.month} onPress={() => act.current.onMonth(m.month)} accessibilityRole="button" accessibilityLabel={t.openMonth(label, m.count)} {...hook({ monthrow: dayKey(m.month) })}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: phone ? 46 : 40, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text numberOfLines={1} style={font(400, phone ? 14.5 : 13.5, { color: th.ink, flex: 1 })}>{label}</Text>
              <Text style={inter(400, 12, { color: th.sub, marginRight: 8, ...TABULAR })}>{m.count}</Text>
              <Icon name="chev" size={14} sw={1.8} color={th.sub} />
            </Pressable>
          )
        })}
      </Block>
    </View>
  )
}

/** a block: its name and number, its first rows, and "Show more" while there are more. Nothing at all when it is empty */
function Block({ kind, title, count, rows, icon, children }: { kind: Kind | "everything"; title: string; count: number; /** how many rows there are */ rows: number; icon?: "starOn"; children: (shown: number) => ReactNode }) {
  const { t, font } = useT()
  const th = useTheme(), c = useCal()
  const phone = usePhone(), boxed = useBoxed()
  const [shown, setShown] = useState(ALL_ROWS)
  if (!rows) return null
  return (
    <Box style={{ paddingHorizontal: phone ? 16 : 22, paddingTop: phone ? 14 : 16, paddingBottom: phone ? 6 : 8 }}>
      <View {...hook({ allblock: kind })} style={boxed ? null : { paddingHorizontal: phone ? 10 : 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 10 }}>
          {icon && <Icon name={icon} size={15} sw={1.4} color={th.ink} />}
          <Text accessibilityRole="header" style={font(600, phone ? 14.5 : 14, { color: th.ink })}>{title}</Text>
          <Text {...hook({ allcount: kind })} style={inter(400, 12, { color: c.sub, ...TABULAR })}>{count}</Text>
        </View>
        {children(shown)}
        {rows > shown && (
          <Pressable onPress={() => setShown((x) => x + ALL_ROWS)} accessibilityRole="button" {...hook({ allmore: kind })}
            style={({ pressed }) => [{ minHeight: phone ? 44 : 38, justifyContent: "center", borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={font(500, 12.5, { color: c.sub })}>{t.showMoreRows} · {rows - shown}</Text>
          </Pressable>
        )}
      </View>
    </Box>
  )
}

function NoteBlock({ kind, title, icon, notes, today, h, onOpen }: { kind: Kind; title: string; icon?: "starOn"; notes: Note[]; today: number; h: RowHandlers; onOpen: (n: Note) => void }) {
  return (
    <Block kind={kind} title={title} icon={icon} count={notes.length} rows={notes.length}>
      {(shown) => notes.slice(0, shown).map((n) => <Line key={n.id} note={n} kind={kind} today={today} on={h.tray === `all:${kind}:${n.id}`} h={h} onOpen={onOpen} />)}
    </Block>
  )
}

/** one note of a block: the day, the words, and what it is (its tag on wide screens, its status, the star; Coming up:
 *  what is planned under the words, and a ring to tick). A tap opens its day; a long press or a right-click its options */
const Line = memo(function Line({ note: n, kind, today, on, h, onOpen }: { note: Note; kind: Kind; today: number; /** its options are open */ on: boolean; h: RowHandlers; onOpen: (n: Note) => void }) {
  const { t, lang, font } = useT()
  const th = useTheme(), c = useCal()
  const phone = usePhone()
  const me = useRef<ViewInstance>(null)
  const place = useMemo((): Place => ({ key: `all:${kind}:${n.id}` }), [kind, n.id])
  const act = useRef({ h, n })
  act.current = { h, n }
  const options = useMemo(() => () => act.current.h.setTray(place, act.current.n, me.current), [place])
  useEffect(() => {
    const el = me.current as unknown as HTMLElement | null
    if (!web || !el?.addEventListener) return
    const menu = (e: Event) => { e.preventDefault(); options() }
    el.addEventListener("contextmenu", menu)
    return () => el.removeEventListener("contextmenu", menu)
  }, [options])
  const coming = kind === "coming"
  const at = shownAt(n), day = coming ? dates.coming(lang, at, today) : dates.listDay(lang, at, today, phone)
  const done = n.status === "done"
  const tag = !phone && !coming ? parseTags(n.body)[0] : undefined
  const soft = softBox(th)
  const words = firstLine(n.body) || n.files?.[0]?.name || t.untitled
  const planned = coming && (n.repeat || n.timed || n.alert)
  return (
    <Pressable ref={me} onPress={() => onOpen(n)} onLongPress={() => { eatClick(); options() }} delayLongPress={450} accessibilityRole="button" accessibilityLabel={`${day.main}${day.sub ? ` ${day.sub}` : ""}, ${words}`}
      {...hook({ allrow: n.id, picked: on && "1" })}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: phone ? 10 : 14, minHeight: coming ? (phone ? 58 : 50) : phone ? 46 : 40, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.6 : 1 },
        on && { backgroundColor: alpha(th.ink, th.dark ? 0.1 : 0.05) }, web && ({ userSelect: "none" } as object), NO_RING]}>
      <View style={{ width: coming ? (phone ? 68 : 84) : phone ? 60 : 84, flexShrink: 0 }}>
        <Text numberOfLines={1} style={font(coming ? 500 : 400, coming ? 12.5 : phone ? 11.5 : 12, { color: coming && day.sub && day.main === t.tomorrow ? th.ink : c.sub, ...TABULAR })}>{day.main}</Text>
        {day.sub ? <Text numberOfLines={1} style={font(400, 11, { color: c.sub, marginTop: 1, ...TABULAR })}>{day.sub}</Text> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={cjk(n.star ? 500 : 400, phone ? 14.5 : 13.5, { color: done ? c.sub : th.ink, lineHeight: phone ? 21 : 20 })}>{words}</Text>
        {planned ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
            <Icon name={n.alert ? "bell" : n.repeat ? "repeat" : "clock"} size={12} sw={1.7} color={c.sub} />
            <Text numberOfLines={1} style={font(400, 11.5, { color: c.sub, flexShrink: 1, ...TABULAR })}>{[n.repeat && t.repeatLine(n.repeat), n.timed && hhmm(at), n.alert && t.alert.short(n.alert)].filter(Boolean).join(" · ")}</Text>
          </View>
        ) : null}
      </View>
      {tag && (
        <View style={[{ height: 20, paddingHorizontal: 8, borderRadius: 10, justifyContent: "center", flexShrink: 0, maxWidth: 120 }, soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: alpha(th.ink, 0.25) }]}>
          <Text numberOfLines={1} style={cjk(500, 11, { color: soft.word })}>{tag}</Text>
        </View>
      )}
      {!coming && n.status && n.status !== "done" && <StatusWord note={n} c={c} />}
      {n.star && <View accessibilityLabel={t.important} style={{ flexShrink: 0 }}><Icon name="starOn" size={coming ? 13 : 14} sw={1.4} color={done ? c.sub : th.ink} /></View>}
      {coming && (
        <Pressable onPress={() => h.onDone(n)} accessibilityRole="button" accessibilityLabel={`${t.markDone}: ${words}`} hitSlop={12} {...hook({ ring: n.id })}
          style={({ pressed }) => [{ width: 28, height: 36, marginRight: -6, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
          {n.status ? <Mark status={n.status} size={phone ? 16 : 14} c={c} /> : <View style={{ width: phone ? 14 : 12, height: phone ? 14 : 12, borderRadius: 8, borderWidth: 1.2, borderColor: c.sub }} />}
        </Pressable>
      )}
    </Pressable>
  )
})

/** "◐ Doing": the status's moon and its word, in its colour */
function StatusWord({ note, c }: { note: Note; c: Cal }) {
  const { t, font } = useT()
  const th = useTheme()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0 }}>
      <Mark status={note.status} size={11} c={c} />
      <Text style={font(500, 11.5, { color: statusOn(note.status!, th).word })}>{t.status[note.status!]}</Text>
    </View>
  )
}
