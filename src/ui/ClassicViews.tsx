/** Classic's day views: everything on frosted panels. List (dots on a thin line), Sessions (white cards that open smoky),
 *  Tags (a card per tag), Chat (glass bubbles). Gestures, the tray and the data are the same as in DayViews. */
import { useEffect, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, useWindowDimensions, View } from "react-native"
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"
import { useT } from "../lib/lang"
import { anyTime, hhmm, parseTags, shownAt, stripTrailingTags, tracesBySession, withTraces, type Note, type Session, type Status, type TagGroup, type Trace } from "../lib/notes"
import { clock } from "../lib/plan"
import { isSimple, parseRich, plain } from "../lib/rich"
import { alpha, mix, statusPill } from "../lib/themes"
import type { Place } from "../lib/tray"
import { usePhone } from "./compact"
import { bubbleMax, NewRow, OUT, range, Reveal, sessionTime, SlideIn, type RowHandlers } from "./DayViews"
import { NoteFiles } from "./Files"
import { DarkVeil, Glass, Panel } from "./Glass"
import { Icon } from "./Icon"
import { TraceLine, TracePress, TraceWords, useOrigin } from "./Moved"
import { QUIET, SOLID } from "./hold"
import { SwipeRow, Words } from "./NoteRow"
import { RichText } from "./RichText"
import { TagChip } from "./TagChip"
import { dotColor, tagTitle, useTagColor } from "./tagColor"
import { TagColorPopover } from "./TagColorPicker"
import { OnTone, useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

const NONE: Trace[] = []
const time = (color: string, extra?: object) => inter(500, 11, { color, fontVariant: ["tabular-nums"], ...extra })

/** select mode: an empty ring, or a filled circle with a tick */
function Check({ on }: { on: boolean }) {
  const t = useTheme()
  const o = useSharedValue(on ? 1 : 0)
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 120, easing: Easing.out(Easing.quad) }) }, [on, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  const size = { width: 20, height: 20, borderRadius: 10 }
  return (
    <Animated.View entering={FadeIn.duration(150)} style={[size, { borderWidth: 1.5, borderColor: t.ring, backgroundColor: t.dark ? "transparent" : "rgba(255,255,255,0.6)" }]}>
      <Animated.View style={[size, { position: "absolute", left: -1.5, top: -1.5, backgroundColor: t.ink, alignItems: "center", justifyContent: "center" }, st]}>
        <Icon name="check" size={13} color={t.bg} sw={2.8} />
      </Animated.View>
    </Animated.View>
  )
}

/** select mode: a tap selects the note; `check` = its circle at the left */
function Pick({ note, h, children, check = true }: { note: Note; h: RowHandlers; children: ReactNode; check?: boolean }) {
  if (!h.selected) return <>{children}</>
  const on = h.selected.has(note.id)
  return (
    <Pressable onPress={() => h.onToggle(note)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={plain(stripTrailingTags(note.body)).slice(0, 60)} style={NO_RING}>
      {check ? <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Check on={on} /><View style={{ flexShrink: 1, flexGrow: 1 }}>{children}</View></View> : children}
    </Pressable>
  )
}

const GLYPH: Record<Status, string> = { todo: "○", doing: "◐", done: "✓" }
/** "◐ Doing"; tap = next status */
function StatusPill({ status, onPress }: { status: Status; onPress?: () => void }) {
  const { t, font } = useT()
  const { fill, word } = statusPill(status, useTheme())
  const style = { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 9, paddingVertical: 2, paddingLeft: 6, paddingRight: 8, backgroundColor: fill } as const
  const body = (
    <>
      <Text selectable={false} style={inter(500, 10, { color: word, lineHeight: 14 })}>{GLYPH[status]}</Text>
      <Text selectable={false} style={font(500, 10, { color: word, lineHeight: 14 })}>{t.status[status]}</Text>
    </>
  )
  if (!onPress) return <View style={style}>{body}</View>
  return <Pressable {...SOLID} onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={t.statusNext(t.status[status])} style={[style, NO_RING]}>{body}</Pressable>
}

/** the words, then the tags as chips: beside a short note; on a row of their own with the status, or under lists. Never
 *  flex:1 (see Body in DayViews). `strong` = the newest note. A moved note says where it came from on that row, after the
 *  status and the tags, and opens its history under it. A note's files (ui/Files) stand under its words, above that row */
function Body({ note, h, strong, size = 15, stack }: { note: Note; h: RowHandlers; strong?: boolean; size?: number; /** the tags on a row of their own under the words (Chat in the apps) */ stack?: boolean }) {
  const t = useTheme()
  const text = stripTrailingTags(note.body)
  const inText = new Set(parseTags(text).map((x) => x.toLowerCase()))
  const tags = parseTags(note.body).filter((x) => !inText.has(x.toLowerCase()))
  const simple = isSimple(parseRich(text)), off = !!h.selected
  const words = text !== "" && (
    <RichText text={text} size={size} weight={strong && simple ? 500 : t.dark ? 300 : 400} done={note.status === "done"} inert={off} onCheck={off ? undefined : (line) => h.onCheck(note, line)} />
  )
  const chips = tags.map((x) => <TagChip key={x} tag={x} on={t} solid={strong} />)
  const from = useOrigin(note, undefined, off)
  const files = note.files?.length ? <NoteFiles note={note} inert={off} top={words ? 8 : 2} /> : null
  // beside the words in one wrapping row; not in the apps' Chat: a bubble sized to its words measured that row one line
  // short on Android, and the next bubble covered the tags
  if (!files && !note.status && simple && !from.label && !stack) return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 4, flexShrink: 1 }}>{words}{chips}</View>
  )
  return (
    <View style={{ flexShrink: 1 }}>
      {words}
      {files}
      {(note.status || chips.length > 0 || from.label) && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: files ? 8 : !words ? 0 : simple ? 5 : 9 }}>
          {note.status && <StatusPill status={note.status} onPress={off ? undefined : () => h.onStatus(note)} />}
          {chips}
          {from.label && <View style={note.status || chips.length ? { marginLeft: 5 } : null}>{from.label}</View>}
        </View>
      )}
      {from.lines}
    </View>
  )
}

/** a short white glow behind a note that was just written */
function Glow({ on }: { on: boolean }) {
  const { dark, classic, ink } = useTheme()
  const o = useSharedValue(on ? 0.7 : 0)
  useEffect(() => { if (on) o.value = withDelay(250, withTiming(0, { duration: 1100, easing: Easing.out(Easing.quad) })) }, [on, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  if (!on || dark) return null
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", left: -10, right: -10, top: 2, bottom: 2, borderRadius: 16, ...(classic?.flat ? { backgroundColor: classic.fill ? alpha(ink, 0.07) : "#EDEEF1" } : { backgroundColor: "rgba(255,255,255,0.9)", boxShadow: "0px 0px 24px rgba(255,255,255,0.95)" }) }, st]} />
}

export function ClassicEmpty({ text }: { text: string }) {
  const { panel } = useTheme().classic!
  return <Panel style={{ paddingVertical: 26, paddingHorizontal: 24 }}><Text style={cjk(300, 14.5, { color: panel.sub, lineHeight: 22 })}>{text}</Text></Panel>
}

// ---- List ----
/** a dot on the thin line, the time, the words. The newest: a black dot with a halo, its words a little bolder */
function ListRow({ note, h, first, last, end = last, gap }: { note: Note; h: RowHandlers; first: boolean; /** the newest note */ last: boolean; /** nothing below it (a trace may follow the newest note) */ end?: boolean; /** above the first note of a session */ gap: number }) {
  const t = useTheme()
  const place: Place = { key: note.id }
  const line = { position: "absolute", left: 3, width: 1, backgroundColor: t.hair } as const
  return (
    <View style={{ paddingTop: gap }}>
      {!first && <View style={[line, { top: 0, height: gap + 23 }]} />}
      {!end && <View style={[line, { top: gap + 23, bottom: 0 }]} />}
      <Glow on={note.id === h.lastAdded} />
      <Pick note={note} h={h} check={false}>
        <SwipeRow note={note} h={h} place={place} style={{ flexDirection: "row", gap: 16, paddingVertical: 12 }}>
          {h.selected ? <View style={{ width: 8, alignItems: "center", marginTop: 2 }}><View style={{ position: "absolute" }}><Check on={h.selected.has(note.id)} /></View></View>
            : <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: last ? t.ink : mix(t.ink, t.bg, 0.65), ...(last ? { boxShadow: `0px 0px 0px 4px ${alpha(t.ink, 0.12)}` } : {}) }} />}
          <Text {...QUIET} style={time(t.sub, { width: 34, paddingTop: 3 })}>{clock(note)}</Text>
          <Words clip={22} style={{ flex: 1 }} acts={-5}><Body note={note} strong={last} h={h} /></Words>
        </SwipeRow>
      </Pick>
    </View>
  )
}

/** what a moved note left on this day: a hollow dot on the line at the time it had here, its first line in a soft grey,
 *  where it went. Tap = go there. Not a note: no swipe, no tray, not selected */
function ListTrace({ trace, h, first, end }: { trace: Trace; h: RowHandlers; first: boolean; end: boolean }) {
  const t = useTheme()
  const line = { position: "absolute", left: 3, width: 1, backgroundColor: t.hair } as const
  return (
    <View>
      {!first && <View style={[line, { top: 0, height: 23 }]} />}
      {!end && <View style={[line, { top: 23, bottom: 0 }]} />}
      <TracePress trace={trace} onPress={h.onTrace} off={!!h.selected} style={{ flexDirection: "row", gap: 16, paddingVertical: 12 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, borderWidth: 1, borderColor: mix(t.ink, t.bg, 0.65), backgroundColor: t.bg }} />
        <Text style={time(t.sub, { width: 34, paddingTop: 3 })}>{hhmm(trace.at)}</Text>
        <View style={{ flex: 1 }}><TraceWords trace={trace} size={15} /></View>
      </TracePress>
    </View>
  )
}

export function ClassicList({ notes, sessions, traces, h, empty }: { notes: Note[]; sessions: Session[]; traces: Trace[]; h: RowHandlers; empty: string }) {
  if (!notes.length && !traces.length) return <ClassicEmpty text={empty} />
  const starts = new Set(sessions.map((s) => s.notes[0]?.id))
  const items = withTraces(notes, traces), newest = notes.at(-1)?.id
  return (
    <Panel style={{ paddingVertical: 12, paddingHorizontal: 22 }}>
      {items.map(({ key, note: n, trace }, i) => (
        <Animated.View key={key} exiting={OUT}>
          {n ? <SlideIn on={n.id === h.lastAdded}><ListRow note={n} h={h} first={i === 0} last={n.id === newest} end={i === items.length - 1} gap={i > 0 && starts.has(n.id) ? 10 : 0} /></SlideIn>
            : <ListTrace trace={trace!} h={h} first={i === 0} end={i === items.length - 1} />}
        </Animated.View>
      ))}
    </Panel>
  )
}

/** the time and the words, in an open session or a tag's card */
function Row({ note, h, place, timeW }: { note: Note; h: RowHandlers; place: Place; timeW?: number }) {
  const t = useTheme()
  return (
    <View>
      <Pick note={note} h={h}>
        <SwipeRow note={note} h={h} place={place} style={{ flexDirection: "row", gap: 14, paddingVertical: 8 }}>
          <Text {...QUIET} style={time(t.sub, { paddingTop: 3, width: timeW })}>{clock(note)}</Text>
          <Words clip={20} style={{ flex: 1 }} acts={-5}><Body note={note} size={14.5} h={h} /></Words>
        </SwipeRow>
      </Pick>
    </View>
  )
}

/** a trace in an open session: the time it had here, its first line in a soft grey, where it went */
function RowTrace({ trace, h }: { trace: Trace; h: RowHandlers }) {
  const t = useTheme()
  return (
    // select mode: the notes stand right of their circles
    <TracePress trace={trace} onPress={h.onTrace} off={!!h.selected} style={{ flexDirection: "row", gap: 14, paddingVertical: 8, paddingLeft: h.selected ? 30 : 0 }}>
      <Text style={time(t.sub, { paddingTop: 3 })}>{hhmm(trace.at)}</Text>
      <View style={{ flex: 1 }}><TraceWords trace={trace} size={14.5} /></View>
    </TracePress>
  )
}

// ---- Sessions ----
/** a white card that turns smoky as it opens. Only its header toggles it: tapping empty space leaves it open */
function Fold({ s, traces, isOpen, onPress, h }: { s: Session & { total?: number }; traces: Trace[]; isOpen: boolean; onPress: () => void; h: RowHandlers }) {
  const { t } = useT()
  const { panel, smoke } = useTheme().classic!
  const on = isOpen ? smoke : panel
  return (
    <Glass dark={panel.dark} radius={26}>
      <DarkVeil on={isOpen} radius={26} />
      <Pressable onPress={onPress} accessibilityRole="button" aria-expanded={isOpen} style={[{ paddingVertical: 18, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 12 }, NO_RING]}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={cjk(600, 15, { color: on.ink })}>{s.title === "Untitled" ? t.untitled : s.title}</Text>
          <Text style={time(on.sub, { marginTop: 4 })}>{range(s, t.nOfM, t.anyTime)}</Text>
        </View>
        <Icon name={isOpen ? "down" : "chev"} size={17} sw={1.9} color={on.sub} />
      </Pressable>
      <Reveal open={isOpen}>
        <OnTone tone={smoke}>
          <View style={{ paddingHorizontal: 20, paddingBottom: 18 }}>
            <View style={{ height: 1, backgroundColor: smoke.hair }} />
            {withTraces(s.notes, traces).map(({ key, note: n, trace }) => (
              <Animated.View key={key} exiting={OUT}>{n ? <NewRow on={n.id === h.lastAdded}><Row note={n} h={h} place={{ key: n.id }} /></NewRow> : <RowTrace trace={trace!} h={h} />}</Animated.View>
            ))}
          </View>
        </OnTone>
      </Reveal>
    </Glass>
  )
}

export function ClassicSessions({ sessions, traces, h, open, setOpen, empty }: {
  sessions: (Session & { total?: number })[]; traces: Trace[]; h: RowHandlers; open: string | null; setOpen: (id: string | null) => void; empty: string
}) {
  if (!sessions.length) return <ClassicList notes={[]} sessions={sessions} traces={traces} h={h} empty={empty} /> // a day whose notes have all moved on
  const left = tracesBySession(sessions, traces)
  return (
    <View style={{ gap: 12 }}>
      {sessions.map((s) => <Fold key={s.id} s={s} traces={left.get(s.id) ?? NONE} isOpen={s.id === open} h={h} onPress={() => { if (h.selected) { h.onToggleSession(s); setOpen(s.id) } else setOpen(s.id === open ? null : s.id) }} />)}
    </View>
  )
}

// ---- Tags ----
/** a card's heading: dot and name, then "08:16 – 11:18 · 8 notes" with the status counts */
function TagHead({ g }: { g: TagGroup }) {
  const { t, font } = useT()
  const th = useTheme()
  const c = useTagColor()(g.tag ?? "")
  // the notes without a clock time (lib/plan) have none to show
  const clocked = g.notes.filter((n) => !anyTime(n)), a = clocked.length ? shownAt(clocked[0]) : 0, b = clocked.length ? shownAt(clocked[clocked.length - 1]) : 0
  const when = !clocked.length ? t.anyTime : a === b ? hhmm(a) : `${hhmm(a)} – ${hhmm(b)}`
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
        <View style={{ width: 9, height: 9, borderRadius: 5, marginLeft: 1, backgroundColor: g.tag && c ? dotColor(c, th) : mix(th.ink, th.bg, g.tag ? 0.58 : 0.75) }} />
        <Text numberOfLines={1} style={cjk(g.tag ? 600 : 500, 15, { flexShrink: 1, color: g.tag ? tagTitle(c, th) : th.sub })}>{g.tag ?? t.noTag}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 5, marginLeft: 18 }}>
        <Text style={time(th.sub, { marginRight: 4 })}>{when} · {t.nNotes(g.notes.length)}</Text>
        {(["doing", "todo", "done"] as const).filter((k) => g.counts[k] > 0).map((k) => {
          const { fill, word } = statusPill(k, th)
          return <View key={k} style={{ borderRadius: 9, paddingVertical: 2, paddingHorizontal: 8, backgroundColor: fill }}><Text style={font(500, 10, { color: word })}>{t.statusCount(k, g.counts[k])}</Text></View>
        })}
      </View>
    </>
  )
}

/** a white card per tag, always open and whole. Its heading picks the tag's colour; in select mode it selects all its notes */
export function ClassicTags({ groups, h, empty }: { groups: TagGroup[]; h: RowHandlers; empty: string }) {
  const { t } = useT()
  const { panel } = useTheme().classic!
  const [pick, setPick] = useState<{ tag: string; at: { x: number; y: number } } | null>(null)
  if (!groups.length) return <ClassicEmpty text={empty} />
  return (
    <View style={{ gap: 12 }}>
      {groups.map((g) => (
        <Panel key={g.id} radius={26} style={{ paddingTop: 18, paddingBottom: 12, paddingHorizontal: 20 }}>
          <Pressable disabled={!h.selected && !g.tag} accessibilityRole="button" accessibilityLabel={g.tag && !h.selected ? t.pickColour(g.tag) : undefined} style={[{ alignSelf: h.selected ? "stretch" : "flex-start" }, NO_RING]}
            onPress={(e) => { if (h.selected) h.onToggleSession(g); else if (g.tag) setPick({ tag: g.tag, at: { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } }) }}>
            <TagHead g={g} />
          </Pressable>
          <View style={{ height: 1, backgroundColor: panel.hair, marginTop: 14, marginBottom: 4 }} />
          {g.notes.map((n) => (
            <Animated.View key={n.id} exiting={OUT}><NewRow on={n.id === h.lastAdded}><Row note={n} h={h} place={{ key: `${g.id}|${n.id}`, group: g.tag }} timeW={34} /></NewRow></Animated.View>
          ))}
        </Panel>
      ))}
      <TagColorPopover tag={pick?.tag ?? null} at={pick?.at ?? null} onClose={() => setPick(null)} />
    </View>
  )
}

// ---- Chat ----
/** white glass bubbles, the newest one smoky */
export function ClassicChat({ sessions, traces, h, empty }: { sessions: Session[]; traces: Trace[]; h: RowHandlers; empty: string }) {
  const winW = useWindowDimensions().width
  const t = useTheme()
  const any = useT().t.anyTime
  const phone = usePhone()
  const trace = (x: Trace) => <Animated.View key={x.key} exiting={OUT}><TraceLine trace={x} onPress={h.onTrace} off={!!h.selected} /></Animated.View>
  if (!sessions.length) return traces.length ? <View style={{ paddingTop: 8 }}>{traces.map(trace)}</View> : <ClassicEmpty text={empty} />
  const last = sessions[sessions.length - 1].notes.at(-1)!.id
  const max = bubbleMax(winW, phone, phone ? 14 : 20)
  const left = tracesBySession(sessions, traces)
  return (
    <View style={{ paddingHorizontal: 2 }}>
      {sessions.map((s) => (
        <View key={s.id}>
          <Text style={time(t.sub, { textAlign: "center", marginTop: 14, marginBottom: 6 })}>{sessionTime(s, any) ?? hhmm(s.start)}</Text>
          {withTraces(s.notes, left.get(s.id) ?? NONE).map(({ note: n, trace: x }) => {
            if (!n) return trace(x!)
            const place: Place = { key: n.id }
            const box = { radius: 21, style: { maxWidth: max, paddingVertical: 11, paddingHorizontal: 17 } } as const
            return (
              <Animated.View key={n.id} exiting={OUT}>
                <SlideIn on={n.id === h.lastAdded} style={{ marginVertical: 7, alignItems: "flex-end" }}>
                  <Pick note={n} h={h}>
                    <SwipeRow note={n} h={h} place={place} bubble={21}>
                      <Words acts="left"><Panel smoke={n.id === last} {...box}><Body note={n} size={16} h={h} stack={Platform.OS !== "web"} /></Panel></Words>
                    </SwipeRow>
                  </Pick>
                </SlideIn>
              </Animated.View>
            )
          })}
        </View>
      ))}
    </View>
  )
}
