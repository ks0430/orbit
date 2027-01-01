/** Timeline · Day: List (each note: a small grey line with its time and status, then the words), Sessions (headers that open to the same rows), Tags, Chat (bubbles).
 *  Swiping, the long press and the mouse icons of a note: NoteRow; its options: NoteTray (the strip above the writing box)
 *  and NoteSheet (phones).
 *  Flat themes put the text straight on the page; Clear Glass puts the same blocks on glass panels (Surface). */
import { memo, useEffect, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, useWindowDimensions, View } from "react-native"
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { anyTime, hhmm, parseTags, stripTrailingTags, tracesBySession, withTraces, type Note, type Session, type Status, type TagGroup, type Trace } from "../lib/notes"
import { clock } from "../lib/plan"
import { plain } from "../lib/rich"
import { mix, statusOn, type Tone } from "../lib/themes"
import type { Place } from "../lib/tray"
import { useDims } from "./compact"
import { NoteFiles } from "./Files"
import { BubbleBox, Surface } from "./Glass"
import { Icon, Phase } from "./Icon"
import { TraceLine, TracePress, TraceWords, useOrigin } from "./Moved"
import { QUIET, SOLID, useWordsSelectable } from "./hold"
import { PICK, SwipeRow, Words, type SwipeHandlers } from "./NoteRow"
import { Chips, RichText } from "./RichText"
import { tagTitle, useTagColor } from "./tagColor"
import { TagColorPopover } from "./TagColorPicker"
import { useTheme } from "./ThemeProvider"
import { COLUMN_MAX } from "./Screen"
import { cjk, CLIP_Y, EDGE, NO_RING, small } from "./theme"

/** a new note rises a little and fades in (gentle ease-out, no spring bounce, so the list doesn't jump) */
export function SlideIn({ on, children, style }: { on: boolean; children: ReactNode; style?: any }) {
  const y = useSharedValue(on ? 18 : 0), o = useSharedValue(on ? 0 : 1)
  useEffect(() => {
    if (!on) return
    y.value = withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) })
    o.value = withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }))
  return <Animated.View style={[style, on && Platform.OS === "web" && ({ willChange: "transform, opacity" } as any), st]}>{children}</Animated.View>
}

/** a note just added to an open session fades in while the session grows to fit it (see Reveal) */
export function NewRow({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? <Animated.View entering={FadeIn.duration(220).delay(60)}>{children}</Animated.View> : <>{children}</>
}

export type RowHandlers = SwipeHandlers & {
  lastAdded: string | null
  onToggle: (n: Note) => void
  /** select mode: tap a session / tag heading = toggle all its notes */
  onToggleSession: (s: { notes: Note[] }) => void
  /** tap a status: next status */
  onStatus: (n: Note) => void
  /** tap a checklist item in a note: tick / untick that line of the body */
  onCheck: (n: Note, line: number) => void
  /** tap the trace a moved note left on an earlier day: go to the day it is on now */
  onTrace: (x: Trace) => void
}

/** select mode: an empty moon, or a full one */
function Check({ on }: { on: boolean }) {
  const t = useTheme()
  const o = useSharedValue(on ? 1 : 0)
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 140, easing: Easing.out(Easing.quad) }) }, [on, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  return (
    <Animated.View entering={FadeIn.duration(150)} style={{ width: 19, height: 19 }}>
      <Phase r={8.5} f={0} />
      <Animated.View style={[{ position: "absolute", left: 0, top: 0 }, st]}><Phase r={8.5} f={1} ring={t.ink} /></Animated.View>
    </Animated.View>
  )
}

/** a row leaves with a short fade (delete, bulk delete) */
export const OUT = FadeOut.duration(160)

/** "◐ Doing": a moon phase and the word in the status's colour; tap = next status (nothing in select mode). `bare` = the moon only */
export function StatusMark({ status, tone, onPress, bare }: { status: Status; tone?: Tone; onPress?: () => void; bare?: boolean }) {
  const { t, font } = useT()
  const th = useTheme()
  const on = tone ?? th
  const c = statusOn(status, on)
  const row = { flexDirection: "row", alignItems: "center", gap: 5 } as const
  const body = (
    <>
      <Phase r={4.5} f={STATUS_PHASE[status]} color={c.moon} ring={c.moon} />
      {!bare && <Text style={font(500, 12, { color: c.word, letterSpacing: 0.24 })}>{t.status[status]}</Text>}
    </>
  )
  if (!onPress) return <View style={row}>{body}</View> // not even a disabled button: a phone's browser would give it the taps meant for the row
  return (
    <Pressable {...SOLID} onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 12 }} accessibilityRole="button" accessibilityLabel={t.statusNext(t.status[status])} style={[row, NO_RING]}>{body}</Pressable>
  )
}

/** in select mode a tap selects the row and `check` shows its moon at the left (also All · List's rows, ui/NoteArc) */
export function Selectable({ note, h, children, check = true }: { note: Note; h: RowHandlers; children: ReactNode; check?: boolean }) {
  if (!h.selected) return <>{children}</>
  const on = h.selected.has(note.id)
  return (
    <Pressable onPress={() => h.onToggle(note)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={plain(stripTrailingTags(note.body)).slice(0, 60)} style={NO_RING}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        {check && <Check on={on} />}
        <View style={check ? { flex: 1 } : { flexShrink: 1 }}>{children}</View>
      </View>
    </Pressable>
  )
}

/** note text with its trailing tags after the last words. Never flex:1: its parents are columns, and on iOS/Android a
 *  flex:1 child of a column grows vertically (in a chat bubble that made the first bubble fill the screen as an empty
 *  white box; the web's flexbox hid it). The callers' wrappers already take the row's remaining width.
 *  A note's files (ui/Files) stand under its words and above its trailing tags. */
function Body({ note, tone, size = 15.5, h, hideTag, stack }: { note: Note; tone?: Tone; size?: number; h: RowHandlers; hideTag?: string | null; stack?: boolean }) {
  const th = useTheme()
  const text = stripTrailingTags(note.body)
  const inText = new Set(parseTags(text).map((t) => t.toLowerCase()))
  const tail = parseTags(note.body).filter((t) => !inText.has(t.toLowerCase()) && t.toLowerCase() !== hideTag?.toLowerCase()).join(" ")
  const off = !!h.selected
  const words = (tags: string) => <RichText text={text} tail={tags} stack={stack} size={size} tone={tone} done={note.status === "done"} inert={off} onCheck={off ? undefined : (line) => h.onCheck(note, line)} />
  if (!note.files?.length) return words(tail)
  return (
    <>
      {text.trim() !== "" && words("")}
      <NoteFiles note={note} tone={tone} inert={off} top={text.trim() ? 8 : 2} />
      {tail !== "" && <View style={{ marginTop: 5 }}><Chips tags={tail.split(" ")} on={tone ?? th} size={size} done={note.status === "done"} /></View>}
    </>
  )
}

const RAIL = 23, TIME = 54
/** a note on the timeline: a small dot on a thin line of the same grey that runs from note to note, the time, the words.
 *  Wide screens give the time a column of its own; phones put it above the words. The only colour is the status's word. */
function TimelineRow({ note, h, first, last }: { note: Note; h: RowHandlers; first: boolean; last: boolean }) {
  const th = useTheme()
  const { t, font } = useT()
  const { phone } = useDims()
  const gap = phone ? 16 : 13 // above and below each note
  const y = gap + (phone ? 7.5 : 11.5) // the dot's centre is the middle of the time
  const grey = mix(th.ink, th.bg, th.dark ? 0.62 : th.surface === "glass" ? 0.82 : 0.68)
  const line = { position: "absolute", left: 4, width: 1, backgroundColor: grey } as const
  const space = 9 // the line stops short of the dot
  const press = h.selected ? undefined : () => h.onStatus(note)
  const place: Place = { key: note.id }
  const from = useOrigin(note, undefined, !!h.selected)
  const when = <Text {...QUIET} style={small(th.sub, { lineHeight: phone ? 15 : 23 })}>{clock(note)}</Text>
  const label = note.status && <Text numberOfLines={1} style={font(500, 12, { color: statusOn(note.status, th).word, lineHeight: 15, letterSpacing: 0.24 })}>{t.status[note.status]}</Text>
  const word = label && press ? (
    <Pressable {...SOLID} onPress={press} hitSlop={{ top: 8, bottom: 6, left: 8, right: 10 }} accessibilityRole="button" accessibilityLabel={t.statusNext(t.status[note.status!])} style={NO_RING}>{label}</Pressable>
  ) : label
  return (
    <View>
      {!first && <View style={[line, { top: 0, height: y - space }]} />}
      {!last && <View style={[line, { top: y + space, bottom: 0 }]} />}
      <View style={{ position: "absolute", left: 1, top: y - 3.5, width: 7, height: 7, borderRadius: 4, backgroundColor: grey }} />
      <SwipeRow note={note} h={h} place={place} style={{ flexDirection: "row", paddingVertical: gap, paddingLeft: RAIL }}>
        {!phone && <View style={{ width: TIME }}>{when}{word}</View>}
        <Words clip style={{ flex: 1 }} acts={phone ? -8.5 : -4.5}>
          {phone && <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6, minHeight: 15 }}>{when}{word}</View>}
          <Body note={note} h={h} />
          {from.label && <View style={{ alignSelf: "flex-start", marginTop: 4 }}>{from.label}</View>}
          {from.lines}
        </Words>
      </SwipeRow>
    </View>
  )
}

/** what a moved note left on this day, at the time it had here: a hollow dot on the line, its first line in a soft grey,
 *  and where it went. Tap = go there. Not a note: no swipe, no tray, not selected */
function TraceRow({ trace, h, first, last }: { trace: Trace; h: RowHandlers; first: boolean; last: boolean }) {
  const th = useTheme()
  const { phone } = useDims()
  const gap = phone ? 16 : 13, y = gap + (phone ? 7.5 : 11.5), space = 9 // as in TimelineRow
  const grey = mix(th.ink, th.bg, th.dark ? 0.62 : th.surface === "glass" ? 0.82 : 0.68)
  const line = { position: "absolute", left: 4, width: 1, backgroundColor: grey } as const
  const when = <Text style={small(th.sub, { lineHeight: phone ? 15 : 23 })}>{hhmm(trace.at)}</Text>
  return (
    // select mode: the notes stand right of their moons
    <View style={h.selected ? { marginLeft: 35 } : null}>
      {!first && <View style={[line, { top: 0, height: y - space }]} />}
      {!last && <View style={[line, { top: y + space, bottom: 0 }]} />}
      <View style={{ position: "absolute", left: 1, top: y - 3.5, width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: grey }} />
      <TracePress trace={trace} onPress={h.onTrace} off={!!h.selected} style={{ flexDirection: "row", paddingVertical: gap, paddingLeft: RAIL }}>
        {!phone && <View style={{ width: TIME }}>{when}</View>}
        <View style={{ flex: 1 }}>
          {phone && <View style={{ marginBottom: 6, minHeight: 15 }}>{when}</View>}
          <TraceWords trace={trace} />
        </View>
      </TracePress>
    </View>
  )
}

/** notes and traces on one dotted line, in time order */
function TimelineRows({ notes, traces, h, soft }: { notes: Note[]; traces: Trace[]; h: RowHandlers; /** in a session: a new note fades in, it does not rise */ soft?: boolean }) {
  const items = withTraces(notes, traces)
  return (
    <>
      {items.map(({ key, note: n, trace }, i) => {
        const first = i === 0, last = i === items.length - 1
        if (!n) return <Animated.View key={key} exiting={OUT}><TraceRow trace={trace!} h={h} first={first} last={last} /></Animated.View>
        const row = <Selectable note={n} h={h}><TimelineRow note={n} h={h} first={first} last={last} /></Selectable>
        return <Animated.View key={key} exiting={OUT}>{soft ? <NewRow on={n.id === h.lastAdded}>{row}</NewRow> : <SlideIn on={n.id === h.lastAdded}>{row}</SlideIn>}</Animated.View>
      })}
    </>
  )
}

// ---- List ----
/** a note in List, like a note on a tag's page: a small grey line (the time, or "Any time", then its status) above the
 *  words, which take the full width. No line, no dots, no time column; every note looks the same. `top` = a little more
 *  room above the first note of a session */
function ListRow({ note, h, top }: { note: Note; h: RowHandlers; top: number }) {
  const th = useTheme()
  const { t, lang } = useT()
  const { phone } = useDims()
  const place: Place = { key: note.id }
  const from = useOrigin(note, undefined, !!h.selected)
  const press = h.selected ? undefined : () => h.onStatus(note)
  const timeless = anyTime(note)
  const meta = [small(th.sub, { lineHeight: 16 }), lang === "zh" && timeless ? cjk(400, 12, { color: th.sub, lineHeight: 16 }) : null]
  return (
    <SwipeRow note={note} h={h} place={place} style={{ paddingTop: 11 + top, paddingBottom: 11 }}>
      <Words clip style={{ flex: 1 }} acts={phone ? -8.5 : -6}>
        <View {...({ dataSet: { meta: "1" } } as object)} style={{ flexDirection: "row", alignItems: "center", marginBottom: 5, minHeight: 16 }}>
          <Text {...QUIET} style={meta}>{timeless ? t.anyTime : clock(note)}</Text>
          {note.status && <Text {...QUIET} style={small(th.sub, { lineHeight: 16, paddingHorizontal: 5 })}>·</Text>}
          {note.status && <StatusMark status={note.status} onPress={press} />}
        </View>
        <Body note={note} h={h} />
        {from.label && <View style={{ alignSelf: "flex-start", marginTop: 4 }}>{from.label}</View>}
        {from.lines}
      </Words>
    </SwipeRow>
  )
}

/** what a moved note left on this day, in List: the time it had here above its first line in a soft grey and where it
 *  went. Tap = go there. Not a note: no swipe, no tray, not selected */
function ListTraceRow({ trace, h, top }: { trace: Trace; h: RowHandlers; top: number }) {
  const th = useTheme()
  return (
    // select mode: the notes stand right of their moons
    <View style={h.selected ? { marginLeft: 35 } : null}>
      <TracePress trace={trace} onPress={h.onTrace} off={!!h.selected} style={{ paddingTop: 11 + top, paddingBottom: 11 }}>
        <Text style={small(th.sub, { lineHeight: 16, marginBottom: 5 })}>{hhmm(trace.at)}</Text>
        <TraceWords trace={trace} />
      </TracePress>
    </View>
  )
}

/** the four Day layouts are memo'd: the page re-renders on every letter typed in the writing box and every frame the
 *  keyboard moves, and their props (the day's notes, the lasting row handlers) do not change then (EV0-111) */
export const DayList = memo(function DayList({ notes, sessions, traces, h, empty }: { notes: Note[]; sessions?: Session[]; traces: Trace[]; h: RowHandlers; empty: string }) {
  if (!notes.length && !traces.length) return <EmptyText text={empty} />
  const starts = new Set((sessions ?? []).map((s) => s.notes[0]?.id))
  const items = withTraces(notes, traces)
  return (
    <Surface pad={7}>
      <View {...({ dataSet: { daylist: "1" } } as object)}>
        {items.map(({ key, note: n, trace }, i) => {
          const top = i > 0 && n && starts.has(n.id) ? 8 : 0 // a little more room between sessions
          if (!n) return <Animated.View key={key} exiting={OUT}><ListTraceRow trace={trace!} h={h} top={0} /></Animated.View>
          return <Animated.View key={key} exiting={OUT}><SlideIn on={n.id === h.lastAdded}><Selectable note={n} h={h}><ListRow note={n} h={h} top={top} /></Selectable></SlideIn></Animated.View>
        })}
      </View>
    </Surface>
  )
})

/** nothing here: one quiet sentence on the page */
export function EmptyText({ text }: { text: string }) {
  const t = useTheme()
  return <Surface pad={16}><Text style={cjk(400, 15.5, { color: t.sub, lineHeight: 24, paddingVertical: t.surface === "flat" ? 11 : 0 })}>{text}</Text></Surface>
}

// ---- Sessions ----
const NONE: Trace[] = []
const EASE = Easing.out(Easing.cubic)
/** opens/closes by animating height (content is measured, never scaled) with a soft fade; while open it also glides
 *  to the new height when a note is added. Stays mounted while closing. `bleed` = what is inside may reach this far past
 *  its sides (the tint of a picked note): the apps cut off everything outside a box that opens and closes */
export function Reveal({ open, children, bleed = 0 }: { open: boolean; children: ReactNode; bleed?: number }) {
  const [mounted, setMounted] = useState(open)
  const [ch, setCh] = useState(0)
  const first = useRef(open) // mounted already open (page load): show at full height, no animation
  const hv = useSharedValue(open ? -1 : 0) // -1 = not measured yet: natural height
  const op = useSharedValue(open ? 1 : 0)
  const natural = first.current && ch === 0 // opened at mount and not measured yet: plain layout
  useEffect(() => {
    if (open) { setMounted(true); return }
    if (!mounted) return
    op.value = withTiming(0, { duration: 140 })
    hv.value = withTiming(0, { duration: 220, easing: EASE }) // rows stay mounted: unmounting fires each row's exit fade, drawn outside the card on the web
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || ch <= 0) return
    if (first.current) { first.current = false; hv.value = ch; return }
    hv.value = withTiming(ch, { duration: 240, easing: EASE })
    op.value = withDelay(40, withTiming(1, { duration: 220 }))
  }, [open, ch]) // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => (hv.value < 0 ? { opacity: op.value } : { height: hv.value, opacity: op.value }))
  if (!mounted) return null
  return (
    <Animated.View style={[CLIP_Y, { marginHorizontal: -bleed, paddingHorizontal: bleed }, Platform.OS === "web" && ({ willChange: "height, opacity" } as any), st]} pointerEvents={open ? "auto" : "none"} aria-hidden={!open}>
      {/* the content is measured as an absolute layer (except when shown open at mount, before it is measured): a normal child of a
          0-height clipped box was sometimes never measured on Android, so a session opened to nothing */}
      <View style={natural ? null : { position: "absolute", left: bleed, right: bleed, top: 0 }} onLayout={(e) => setCh(e.nativeEvent.layout.height)}>{children}</View>
    </Animated.View>
  )
}

/** "09:12 – 11:40 · 4"; with a tag filter: "· 5 of 11 notes". The day's notes without a clock time: "Any time · 2" */
export const range = (s: Session & { total?: number }, nOfM: (n: number, m: number) => string, any?: string) =>
  `${sessionTime(s, any) ?? `${hhmm(s.start)} – ${hhmm(s.end)}`} · ${s.total != null ? nOfM(s.notes.length, s.total) : s.notes.length}`
/** `any` ("Any time") for the group of notes without a clock time; otherwise nothing */
export const sessionTime = (s: Session, any?: string): string | null => (any && s.notes[0] && anyTime(s.notes[0]) ? any : null)

/** one session: its first words, the time, and (open) its notes on the same dotted timeline as List. Only the header toggles it:
 *  tapping empty space leaves it open */
function Fold({ title, meta, isOpen, onPress, notes, traces, h }: { title: string; meta: string; isOpen: boolean; onPress: () => void; notes: Note[]; traces: Trace[]; h: RowHandlers }) {
  const t = useTheme()
  const { phone } = useDims()
  return (
    <>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}
        style={[{ paddingVertical: 15, flexDirection: "row", alignItems: "center", gap: 12 }, NO_RING]}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={cjk(500, 16, { color: t.ink, lineHeight: 21 })}>{title}</Text>
          <Text style={small(t.sub, { marginTop: 4, lineHeight: 15 })}>{meta}</Text>
        </View>
        <Icon name={isOpen ? "down" : "chev"} size={15} color={t.sub} />
      </Pressable>
      <Reveal open={isOpen} bleed={PICK}>
        <View style={{ marginTop: phone ? -10 : -6, marginBottom: phone ? 6 : 10 }}><TimelineRows notes={notes} traces={traces} h={h} soft /></View>
      </Reveal>
    </>
  )
}

export const DaySessions = memo(function DaySessions({ sessions, traces, h, open, setOpen, empty }: {
  sessions: (Session & { total?: number })[]; traces: Trace[]; h: RowHandlers; open: string | null; setOpen: (id: string | null) => void; empty: string
}) {
  const { t } = useT()
  const th = useTheme()
  if (!sessions.length) return <DayList notes={[]} traces={traces} h={h} empty={empty} /> // a day whose notes have all moved on
  const glass = th.surface === "glass"
  const left = tracesBySession(sessions, traces)
  return (
    <View style={{ gap: glass ? 10 : 0, marginTop: glass ? 0 : -4 }}>
      {sessions.map((s, i) => {
        const isOpen = s.id === open
        return (
          <Surface key={s.id} pad={0} style={!glass && i > 0 ? { borderTopWidth: 1, borderTopColor: th.hair } : null}>
            <Fold title={s.title === "Untitled" ? t.untitled : s.title} meta={range(s, t.nOfM, t.anyTime)} isOpen={isOpen} notes={s.notes} traces={left.get(s.id) ?? NONE} h={h}
              onPress={() => { if (h.selected) { h.onToggleSession(s); setOpen(s.id) } else setOpen(isOpen ? null : s.id) }} />
          </Surface>
        )
      })}
    </View>
  )
})

// ---- Tags ----
// what was opened by hand (finished notes of a tag, long notes) stays open while the app runs
const opened = new Set<string>()
function useOpened(): [(k: string) => boolean, (k: string) => void] {
  const [, draw] = useState(0)
  return [(k) => opened.has(k), (k) => { if (!opened.delete(k)) opened.add(k); draw((x) => x + 1) }]
}

/** a long note in the Tags view: its first line as a title and two quiet lines of the rest */
const BRIEF = 180
function brief(body: string): { title: string; rest: string } | null {
  const text = plain(stripTrailingTags(body))
  const lines = text.split("\n")
  const wide = text.length + text.replace(/[^\u2e80-\uffef]/g, "").length // Chinese characters take two places
  if (lines.length <= 3 && wide <= BRIEF) return null
  return { title: lines[0], rest: lines.slice(1).join("  ·  ") }
}

const GUTTER = 22

/** one note of a tag: its moon (or a small dot) in a gutter, so all texts share one left edge, then the words and the time */
function TagRow({ note, h, group, tag, line, open, onOpen }: { note: Note; h: RowHandlers; group: string; tag: string | null; line: boolean; open: boolean; onOpen: () => void }) {
  const sel = useWordsSelectable()
  const { t, font } = useT()
  const gap = useDims().phone ? 13 : 10
  const place: Place = { key: `${group}|${note.id}`, group: tag }
  const th = useTheme()
  const b = brief(note.body)
  const from = useOrigin(note, undefined, !!h.selected)
  const more = (label: string) => (
    <Pressable {...SOLID} onPress={onOpen} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 3, marginTop: 6, alignSelf: "flex-start", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={font(500, 12.5, { color: th.sub })}>{label}</Text>
      <View style={open ? { transform: [{ rotate: "180deg" }] } : null}><Icon name="down" size={12} color={th.sub} /></View>
    </Pressable>
  )
  return (
    <View>
      {line && <View style={{ position: "absolute", left: GUTTER, right: 0, top: 0, height: 1, backgroundColor: th.hair }} />}
      <SwipeRow note={note} h={h} place={place} style={{ flexDirection: "row", paddingVertical: gap }}>
        <View style={{ width: GUTTER, paddingTop: 7 }}>
          {note.status ? <StatusMark bare status={note.status} onPress={h.selected ? undefined : () => h.onStatus(note)} />
            : <View style={{ width: 4, height: 4, borderRadius: 2, marginLeft: 2.5, marginTop: 2.5, backgroundColor: th.ring }} />}
        </View>
        <Words clip={8} style={{ flex: 1 }} acts={-4.5}>
          {b && !open ? (
            <>
              <Text selectable={sel} numberOfLines={b.rest ? 1 : 3} style={cjk(b.rest ? 600 : 400, 15.5, { color: note.status === "done" ? th.sub : th.ink, lineHeight: 23.25 })}>{b.title}</Text>
              {b.rest !== "" && <Text selectable={sel} numberOfLines={2} style={cjk(400, 14, { color: th.sub, lineHeight: 21, marginTop: 2 })}>{b.rest}</Text>}
              {!!note.files?.length && <NoteFiles note={note} inert={!!h.selected} />}
            </>
          ) : <Body note={note} h={h} hideTag={tag} />}
          {from.label && <View style={{ alignSelf: "flex-start", marginTop: 4 }}>{from.label}</View>}
          {from.lines}
          {b && !h.selected && more(open ? t.showLess : t.showMore)}
        </Words>
        <Text {...QUIET} style={small(th.sub, { marginLeft: 16, lineHeight: 23.25 })}>{clock(note)}</Text>
      </SwipeRow>
    </View>
  )
}

/** every tag of the day with its notes, always open: name and count, then the notes with thin lines between them. The
 *  finished ones are one line at the end ("● 8 done") that opens; long notes are shortened. Tap a name to pick the
 *  tag's colour; in select mode it selects all the tag's notes. "No tag" comes last. */
export const DayTags = memo(function DayTags({ groups, h, empty }: { groups: TagGroup[]; h: RowHandlers; empty: string }) {
  const { t, font } = useT()
  const th = useTheme()
  const color = useTagColor()
  const { phone } = useDims()
  const [pick, setPick] = useState<{ tag: string; at: { x: number; y: number } } | null>(null)
  const [isOpen, toggle] = useOpened()
  if (!groups.length) return <EmptyText text={empty} />
  return (
    <View style={{ gap: th.surface === "glass" ? 10 : phone ? 34 : 28 }}>
      {groups.map((g) => {
        const todo = g.notes.filter((n) => n.status !== "done"), done = g.notes.filter((n) => n.status === "done")
        const key = `done:${g.tag?.toLowerCase() ?? ""}`
        const showDone = isOpen(key) || !!h.selected // selecting a tag's notes must show all of them
        const row = (n: Note, line: boolean, late?: boolean) => (
          <Animated.View key={n.id} entering={late ? FadeIn.duration(200) : undefined} exiting={OUT}>
            <NewRow on={n.id === h.lastAdded}>
              <Selectable note={n} h={h}><TagRow note={n} h={h} group={g.id} tag={g.tag} line={line} open={isOpen(n.id)} onOpen={() => toggle(n.id)} /></Selectable>
            </NewRow>
          </Animated.View>
        )
        return (
          <Surface key={g.id}>
            <Pressable disabled={!h.selected && !g.tag} accessibilityRole="button" accessibilityLabel={g.tag && !h.selected ? t.pickColour(g.tag) : undefined} hitSlop={{ top: 8, bottom: 4 }}
              onPress={(e) => { if (h.selected) h.onToggleSession(g); else if (g.tag) setPick({ tag: g.tag, at: { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } }) }}
              style={[{ flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 2, alignSelf: "flex-start" }, NO_RING]}>
              <Text numberOfLines={1} style={cjk(600, 18, { color: g.tag ? tagTitle(color(g.tag), th) : th.ink, letterSpacing: -0.18, lineHeight: 24, flexShrink: 1 })}>{g.tag ?? t.noTag}</Text>
              <Text style={cjk(400, 13, { color: th.sub })}>{g.notes.length}</Text>
            </Pressable>
            {todo.map((n, i) => row(n, i > 0))}
            {done.length > 0 && !h.selected && (
              <Pressable onPress={() => toggle(key)} accessibilityRole="button" accessibilityState={{ expanded: showDone }}
                style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", paddingVertical: phone ? 13 : 10, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                {todo.length > 0 && <View style={{ position: "absolute", left: GUTTER, right: 0, top: 0, height: 1, backgroundColor: th.hair }} />}
                <View style={{ width: GUTTER }}><Phase r={4.5} f={STATUS_PHASE.done} color={statusOn("done", th).moon} ring={statusOn("done", th).moon} /></View>
                <Text style={font(500, 14, { color: th.sub, lineHeight: 21, marginRight: 5 })}>{t.nDone(done.length)}</Text>
                <Icon name={showDone ? "down" : "chev"} size={13} color={th.sub} />
              </Pressable>
            )}
            {showDone && done.map((n, i) => row(n, i > 0 || todo.length > 0 || !h.selected, !h.selected))}
          </Surface>
        )
      })}
      <TagColorPopover tag={pick?.tag ?? null} at={pick?.at ?? null} onClose={() => setPick(null)} />
    </View>
  )
})

// ---- Chat ----
/** how wide a bubble may get: most of the column (in px: a share in % does not work on a box that hugs its words). With a
 *  mouse the three icons need their place left of the widest one. `pad` = the page's margin at each side */
export const bubbleMax = (winW: number, phone: boolean, pad: number): number => {
  const col = Math.min(winW, COLUMN_MAX) - 2 * pad
  return Math.round(phone ? col * 0.88 : Math.min(col * 0.8, col - 122))
}
/** what is in a bubble: the words, then the status and (a moved note) where it came from, on one quiet line */
export function Said({ note: n, tone, h, size = 16.5, hideTag, day }: { note: Note; tone: Tone; h: RowHandlers; size?: number; /** a tag not to repeat */ hideTag?: string | null; /** "for Fri 18 Dec", when it stands on another day */ day?: string | null }) {
  const from = useOrigin(n, tone, !!h.selected)
  return (
    <>
      {/* the apps: the tags under the words (see RichText) */}
      <Body note={n} tone={tone} size={size} h={h} hideTag={hideTag} stack={Platform.OS !== "web"} />
      {(n.status || from.label || day) && (
        <View style={{ marginTop: 4, marginBottom: 1, alignSelf: "flex-start", flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4 }}>
          {n.status && <StatusMark status={n.status} tone={tone} onPress={h.selected ? undefined : () => h.onStatus(n)} />}
          {day && <Text style={small(tone.sub)}>{day}</Text>}
          {from.label}
        </View>
      )}
      {from.lines}
    </>
  )
}

export const DayChat = memo(function DayChat({ sessions, traces, h, empty }: { sessions: Session[]; traces: Trace[]; h: RowHandlers; empty: string }) {
  const winW = useWindowDimensions().width
  const { phone } = useDims()
  const t = useTheme()
  const any = useT().t.anyTime
  const photo = t.bgMode === "photo"
  const trace = (x: Trace) => <Animated.View key={x.key} exiting={OUT}><TraceLine trace={x} onPress={h.onTrace} off={!!h.selected} tone={photo ? t.softTone : undefined} soft={photo ? t.soft : undefined} /></Animated.View>
  if (!sessions.length) return traces.length ? <View>{traces.map(trace)}</View> : <EmptyText text={empty} />
  const max = bubbleMax(winW, phone, phone ? 20 : EDGE)
  // all bubbles alike (look.bubble: auto = soft grey on a dark page, dark on a light one), with a ring of the page's own
  // colour around each, so a dark one never merges with a dark element behind it. No outline, even when the bubble's
  // colour is close to the page's: the bubble style (look.bubbleStyle) is how they stand out (EV0-105)
  const tone = t.bubble
  const edge = t.bgMode === "photo" ? undefined : `0px 0px 0px 3px ${t.page}`
  const left = tracesBySession(sessions, traces)
  return (
    <View>
      {sessions.map((s, i) => (
        <View key={s.id}>
          <View style={{ alignSelf: "center", marginTop: i ? 14 : 0, marginBottom: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9, ...(photo ? { backgroundColor: t.soft } : {}) }}>
            <Text style={small(photo ? t.softTone.sub : t.sub)}>{sessionTime(s, any) ?? hhmm(s.start)}</Text>
          </View>
          {withTraces(s.notes, left.get(s.id) ?? NONE).map(({ note: n, trace: x }) => {
            if (!n) return trace(x!)
            const box = { maxWidth: max, paddingVertical: 11, paddingHorizontal: 16, borderRadius: 20 } as const
            const inside = <Said note={n} tone={tone} h={h} />
            return (
              <Animated.View key={n.id} exiting={OUT}>
                <SlideIn on={n.id === h.lastAdded} style={{ marginVertical: phone ? 6 : 4, alignItems: "flex-end" }}>
                  <Selectable note={n} h={h}>
                    <SwipeRow note={n} h={h} place={{ key: n.id }} bubble={20}><Words acts="left"><BubbleBox radius={20} style={box} edge={edge}>{inside}</BubbleBox></Words></SwipeRow>
                  </Selectable>
                </SlideIn>
              </Animated.View>
            )
          })}
        </View>
      ))}
    </View>
  )
})

export function useDaySessionOpen(sessions: Session[], wanted?: string | null) {
  const [open, setOpen] = useState<string | null>(null)
  const latest = sessions.at(-1)?.id ?? null
  const key = sessions.map((s) => s.id).join(",")
  useEffect(() => setOpen(wanted && sessions.some((s) => s.id === wanted) ? wanted : latest), [key, wanted]) // eslint-disable-line react-hooks/exhaustive-deps
  return [open, setOpen] as const
}
