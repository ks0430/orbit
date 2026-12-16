/** Timeline · Day: List (thin line + dots), Sessions (glass cards that spring open), Chat (bubbles) */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Enter } from "./Enter"
import { Platform, Pressable, Text, useWindowDimensions, View } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, {
  Easing, FadeIn, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming,
} from "react-native-reanimated"
import { useT } from "../lib/lang"
import { hhmm, NO_TAG_COLOR, parseTags, stripTrailingTags, type Note, type Session, type Status, type TagGroup } from "../lib/notes"
import { isSimple, parseRich, plain } from "../lib/rich"
import { DarkVeil, Glass } from "./Glass"
import { Icon } from "./Icon"
import { RichText } from "./RichText"
import { chipColors, dotColor, titleColor, useTagColor } from "./tagColor"
import { TagColorPopover } from "./TagColorPicker"
import { C, cjk, inter, T } from "./theme"

/** a new note rises a little and fades in (gentle ease-out, no spring bounce, so the list doesn't jump) */
function SlideIn({ on, children, style }: { on: boolean; children: React.ReactNode; style?: any }) {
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
function NewRow({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? <Animated.View entering={FadeIn.duration(220).delay(60)}>{children}</Animated.View> : <>{children}</>
}

export type RowHandlers = {
  onLongPress: (n: Note) => void
  onSwipe: (n: Note) => void
  quickFor: string | null
  quickTags: string[]
  onQuickTag: (n: Note, tag: string) => void
  lastAdded: string | null
  /** select mode (bulk delete): null = off */
  selected: Set<string> | null
  onToggle: (n: Note) => void
  /** select mode: tap a session / tag card = toggle all its notes */
  onToggleSession: (s: { notes: Note[] }) => void
  /** tap a status pill: next status */
  onStatus: (n: Note) => void
  /** tap a checklist item in a note: tick / untick that line of the body */
  onCheck: (n: Note, line: number) => void
}

/** select mode: an empty ring, or a filled circle with a tick (dark on light panels, white on dark ones) */
function Check({ on, dark }: { on: boolean; dark?: boolean }) {
  const o = useSharedValue(on ? 1 : 0)
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 120, easing: Easing.out(Easing.quad) }) }, [on, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  const fill = dark ? "#fff" : C.ink
  return (
    <Animated.View entering={FadeIn.duration(150)} style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: dark ? "rgba(255,255,255,0.45)" : "rgba(28,31,36,0.28)", backgroundColor: dark ? "transparent" : "rgba(255,255,255,0.6)" }}>
      <Animated.View style={[{ position: "absolute", left: -1.5, top: -1.5, width: 20, height: 20, borderRadius: 10, backgroundColor: fill, alignItems: "center", justifyContent: "center" }, st]}>
        <Icon name="check" size={12} color={dark ? C.ink : "#fff"} sw={1.9} />
      </Animated.View>
    </Animated.View>
  )
}

/** a row leaves with a short fade (delete, bulk delete) */
const OUT = FadeOut.duration(160)

/** a trailing tag as a small chip in the tag's colour (white when it has none). on: the panel behind it ("solid" = filled, for the newest note) */
export function Chip({ label, on = "light" }: { label: string; on?: "light" | "dark" | "solid" }) {
  const c = chipColors(useTagColor()(label), on)
  return (
    <View style={{ borderRadius: 12, paddingVertical: 3, paddingHorizontal: 10, backgroundColor: c.bg, ...(c.shadow ? { boxShadow: c.shadow } : {}) }}>
      <Text style={cjk(500, 11, { color: c.fg })}>{label}</Text>
    </View>
  )
}

// status pill colours (dark panel / light panel), from the design
const PILL: Record<Status, { glyph: string; dark: [string, string]; light: [string, string] }> = {
  todo: { glyph: "○", dark: ["rgba(255,255,255,0.12)", "#d6dae0"], light: ["rgba(28,31,36,0.07)", "#4a5160"] },
  doing: { glyph: "◐", dark: ["rgba(184,147,90,0.28)", "#f0d3a6"], light: ["rgba(184,147,90,0.2)", "#85642f"] },
  done: { glyph: "✓", dark: ["rgba(110,154,126,0.28)", "#bfe0c9"], light: ["rgba(110,154,126,0.2)", "#4B7358"] },
}
export const pillColors = (st: Status, dark?: boolean) => {
  const [bg, fg] = PILL[st][dark ? "dark" : "light"]
  return { bg, fg }
}

/** "◐ Doing" before a note's text; tap = next status (none in select mode) */
export function StatusPill({ status, dark, onPress, size = 15 }: { status: Status; dark?: boolean; onPress?: () => void; size?: number }) {
  const { t, font } = useT()
  const c = pillColors(status, dark)
  return (
    <Pressable onPress={onPress} disabled={!onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={t.statusNext(t.status[status])}
      style={[{ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 9, paddingVertical: 2, paddingLeft: 6, paddingRight: 8, backgroundColor: c.bg }, Platform.OS === "web" ? ({ outlineStyle: "none", cursor: onPress ? "pointer" : "default" } as object) : null]}>
      <Text style={inter(500, 10, { color: c.fg, lineHeight: 14 })}>{PILL[status].glyph}</Text>
      <Text style={font(500, 10, { color: c.fg, lineHeight: 14 })}>{t.status[status]}</Text>
    </Pressable>
  )
}

/** a short white glow behind a note that was just written */
function Glow({ on }: { on: boolean }) {
  const o = useSharedValue(on ? 0.7 : 0)
  useEffect(() => {
    if (on) o.value = withDelay(250, withTiming(0, { duration: 1100, easing: Easing.out(Easing.quad) }))
  }, [on, o])
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  if (!on) return null
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: -10, right: -10, top: 2, bottom: 2, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.9)", boxShadow: "0px 0px 24px rgba(255,255,255,0.95)" }, st]} />
  )
}

/** long press: the note sheet */
function Swipeable({ note, h, children, check = "left", dark }: { note: Note; h: RowHandlers; children: ReactNode; check?: "left" | "none"; dark?: boolean }) {
  if (h.selected) {
    const on = h.selected.has(note.id)
    return (
      <Pressable onPress={() => h.onToggle(note)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={plain(stripTrailingTags(note.body)).slice(0, 60)}>
        {check === "none" ? children : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Check on={on} dark={dark} />
            <View style={{ flexShrink: 1 }}>{children}</View>
          </View>
        )}
      </Pressable>
    )
  }
  return <SwipeRow note={note} h={h}>{children}</SwipeRow>
}

function SwipeRow({ note, h, children }: { note: Note; h: RowHandlers; children: ReactNode }) {
  // only long press here: a horizontal swipe always changes the day (a row swipe for quick tags fought with it).
  // Tags are added from the long-press sheet.
  const long = Gesture.LongPress().minDuration(420).onStart(() => runOnJS(h.onLongPress)(note))
  return (
    <GestureDetector gesture={long} touchAction="pan-y">
      <View>{children}</View>
    </GestureDetector>
  )
}

function QuickTags({ note, h, dark }: { note: Note; h: RowHandlers; dark?: boolean }) {
  const { t: tr, font } = useT()
  if (h.quickFor !== note.id) return null
  const have = parseTags(note.body).map((t) => t.toLowerCase())
  const tags = h.quickTags.filter((t) => !have.includes(t.toLowerCase())).slice(0, 3)
  return (
    <Animated.View entering={FadeIn.duration(150)} style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
      {tags.length === 0 && <Text style={font(400, 12, { color: dark ? C.darkSub : C.sub })}>{tr.noTagsHint}</Text>}
      {tags.map((t, i) => (
        <Enter key={t} delay={i * 40} scale={0.9} duration={160}>
          <Pressable onPress={() => h.onQuickTag(note, t)} accessibilityLabel={tr.addTag(t)}>
            <Glass dark={dark} radius={14} style={{ paddingVertical: 5, paddingHorizontal: 12 }}>
              <Text style={cjk(500, 12, { color: dark ? "#fff" : C.text })}>+ {t}</Text>
            </Glass>
          </Pressable>
        </Enter>
      ))}
    </Animated.View>
  )
}

/** note text + trailing tag chips. Never flex:1: its parents are columns, and on iOS/Android a flex:1 child of a
 *  column grows vertically (in a chat bubble that made the first bubble fill the screen as an empty white box; the
 *  web's flexbox hid it). The callers' wrappers already take the row's remaining width. */
function Body({ note, strong, dark, size = 15, h }: { note: Note; strong?: boolean; dark?: boolean; size?: number; h: RowHandlers }) {
  const tags = parseTags(note.body)
  const text = stripTrailingTags(note.body)
  const inText = new Set(parseTags(text).map((t) => t.toLowerCase()))
  const trailing = tags.filter((t) => !inText.has(t.toLowerCase()))
  const simple = isSimple(parseRich(text))
  // the newest note is a little bolder, but not a structured one: its own bold and headings must stand out
  const weight = strong && simple ? 500 : dark ? 300 : 400
  const off = !!h.selected
  const body = text !== "" && (
    <RichText text={text} size={size} weight={weight} dark={dark} done={note.status === "done"} inert={off} onCheck={off ? undefined : (line) => h.onCheck(note, line)} />
  )
  const chips = trailing.map((t) => <Chip key={t} label={t} on={dark ? "dark" : strong ? "solid" : "light"} />)
  // with a status, or several blocks (lists, headings…): the text keeps the full width and the status pill and chips
  // get a row under it, so text, pill and tags all start on one left edge
  if (note.status || !simple) return (
    <View style={{ flexShrink: 1 }}>
      {body}
      {(note.status || chips.length > 0) && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: !body ? 0 : simple ? 5 : 9 }}>
          {note.status && <StatusPill status={note.status} dark={dark} size={size} onPress={off ? undefined : () => h.onStatus(note)} />}
          {chips}
        </View>
      )}
    </View>
  )
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 4, flexShrink: 1 }}>
      {body}
      {chips}
    </View>
  )
}

// ---- List ----
export function DayList({ notes, sessions, h, empty }: { notes: Note[]; sessions: Session[]; h: RowHandlers; empty: string }) {
  if (!notes.length) return <EmptyPanel text={empty} />
  const firstOfSession = new Set(sessions.map((s) => s.notes[0].id))
  const lastId = notes[notes.length - 1].id
  return (
    <Glass radius={30} style={{ paddingVertical: 12, paddingHorizontal: 22 }}>
      <View style={{ position: "absolute", left: 25, top: 34, bottom: 34, width: 1, backgroundColor: C.line }} />
      {notes.map((n, i) => {
        const last = n.id === lastId
        return (
          <Animated.View key={n.id} exiting={OUT} style={{ marginTop: i > 0 && firstOfSession.has(n.id) ? 10 : 0 }}>
          <SlideIn on={n.id === h.lastAdded}>
            <Glow on={n.id === h.lastAdded} />
            <Swipeable note={n} h={h} check="none">
              <View style={{ flexDirection: "row", gap: 16, paddingVertical: 12 }}>
                {h.selected ? (
                  <View style={{ width: 8, alignItems: "center", marginTop: 2 }}><View style={{ position: "absolute" }}><Check on={h.selected.has(n.id)} /></View></View>
                ) : (
                  <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: last ? C.ink : "rgba(28,31,36,0.35)", ...(last ? { boxShadow: "0px 0px 0px 4px rgba(28,31,36,0.12)" } : {}) }} />
                )}
                <Text style={[T.time, { width: 34, paddingTop: 3 }]}>{hhmm(n.created)}</Text>
                <View style={{ flex: 1 }}>
                  <Body note={n} strong={last} h={h} />
                  <QuickTags note={n} h={h} />
                </View>
              </View>
            </Swipeable>
          </SlideIn>
          </Animated.View>
        )
      })}
    </Glass>
  )
}

export function EmptyPanel({ text }: { text: string }) {
  return (
    <Glass radius={30} style={{ paddingVertical: 26, paddingHorizontal: 24 }}>
      <Text style={cjk(300, 14.5, { color: C.sub, lineHeight: 22 })}>{text}</Text>
    </Glass>
  )
}

// ---- Sessions ----
const EASE = Easing.out(Easing.cubic)
/** opens/closes by animating height (content is measured, never scaled) with a soft fade; while open it also glides
 *  to the new height when a note is added. Stays mounted while closing. */
function Reveal({ open, children }: { open: boolean; children: ReactNode }) {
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
    <Animated.View style={[{ overflow: "hidden" }, Platform.OS === "web" && ({ willChange: "height, opacity" } as any), st]} pointerEvents={open ? "auto" : "none"} aria-hidden={!open}>
      {/* the content is measured as an absolute layer (except when shown open at mount, before it is measured): a normal child of a
          0-height clipped box was sometimes never measured on Android, so a session opened to nothing */}
      <View style={natural ? null : { position: "absolute", left: 0, right: 0, top: 0 }} onLayout={(e) => setCh(e.nativeEvent.layout.height)}>{children}</View>
    </Animated.View>
  )
}

/** "09:12 – 11:40 · 4"; with a tag filter: "· 5 of 11 notes" */
const range = (s: Session & { total?: number }, nOfM: (n: number, m: number) => string) =>
  `${hhmm(s.start)} – ${hhmm(s.end)} · ${s.total != null ? nOfM(s.notes.length, s.total) : s.notes.length}`

/** a white card that opens into the dark panel with its session's notes */
/** only the header (and, while closed, the card's bottom edge) toggles it: a long press on a row inside must not
 *  collapse the card when the finger lifts, and tapping empty space in an open card leaves it open */
function FoldCard({ isOpen, onPress, notes, h, children }: { isOpen: boolean; onPress: () => void; notes: Note[]; h: RowHandlers; children: ReactNode }) {
  const web = Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null
  return (
      <Glass radius={26}>
        <DarkVeil on={isOpen} radius={26} />
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={[{ paddingTop: 18, paddingHorizontal: 20 }, web]}>
          {children}
        </Pressable>
        <Reveal open={isOpen}>
          <View style={{ paddingHorizontal: 20 }}>
            <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 14, marginBottom: 4 }} />
            {notes.map((n) => (
              <Animated.View key={n.id} exiting={OUT}>
              <NewRow on={n.id === h.lastAdded}>
              <Swipeable note={n} h={h} dark>
                <View style={{ flexDirection: "row", gap: 14, paddingVertical: 8 }}>
                  <Text style={[T.time, { color: C.darkSub, paddingTop: 3 }]}>{hhmm(n.created)}</Text>
                  <View style={{ flex: 1 }}>
                    <Body note={n} dark size={14.5} strong={false} h={h} />
                    <QuickTags note={n} h={h} dark />
                  </View>
                </View>
              </Swipeable>
              </NewRow>
              </Animated.View>
            ))}
          </View>
        </Reveal>
        <Pressable onPress={isOpen ? undefined : onPress} disabled={isOpen} accessible={false} style={[{ height: 18 }, web]} />
      </Glass>
  )
}

export function DaySessions({ sessions, h, open, setOpen, empty }: {
  sessions: (Session & { total?: number })[]; h: RowHandlers; open: string | null; setOpen: (id: string | null) => void; empty: string
}) {
  const { t } = useT()
  if (!sessions.length) return <EmptyPanel text={empty} />
  return (
    <View style={{ gap: 12 }}>
      {sessions.map((s) => {
        const isOpen = s.id === open
        return (
          <View key={s.id}>
            <FoldCard isOpen={isOpen} notes={s.notes} h={h} onPress={() => { if (h.selected) { h.onToggleSession(s); setOpen(s.id) } else setOpen(isOpen ? null : s.id) }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={cjk(600, 15, { color: isOpen ? "#fff" : C.text })}>{s.title === "Untitled" ? t.untitled : s.title}</Text>
                  <Text style={[T.time, { marginTop: 4, color: isOpen ? C.darkSub : C.sub }]}>{range(s, t.nOfM)}</Text>
                </View>
                <Icon name={isOpen ? "down" : "chev"} size={14} color={isOpen ? C.darkSub : C.sub} />
              </View>
            </FoldCard>
          </View>
        )
      })}
    </View>
  )
}

// ---- Tags ----
/** one always-open white card per tag for the day: dot + name, "08:16 – 11:18 · 8 notes" with the status counts, a thin
 *  line, then the notes in the light style. The dot opens the colour picker (it never toggles anything); in select
 *  mode tapping the header selects all the card's notes. "No tag" comes last (tagGroups' order). */
export function DayTags({ groups, h, empty }: { groups: TagGroup[]; h: RowHandlers; empty: string }) {
  const { t, font } = useT()
  const color = useTagColor()
  const [pick, setPick] = useState<{ tag: string; at: { x: number; y: number } } | null>(null)
  if (!groups.length) return <EmptyPanel text={empty} />
  const web = Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null
  return (
    <View style={{ gap: 12 }}>
      {groups.map((g) => {
        const c = g.tag ? color(g.tag) : undefined
        const when = g.start === g.end ? hhmm(g.start) : `${hhmm(g.start)} – ${hhmm(g.end)}`
        const pills = (["doing", "todo", "done"] as const).filter((k) => g.counts[k] > 0)
        const header = (
          <View>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {g.tag ? (
                <Pressable onPress={(e) => setPick({ tag: g.tag!, at: { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } })} disabled={!!h.selected} hitSlop={8}
                  accessibilityRole="button" accessibilityLabel={t.pickColour(g.tag)}
                  style={[{ width: 20, height: 20, marginLeft: -5, marginRight: 4, alignItems: "center", justifyContent: "center" }, web]}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: dotColor(c) }} />
                </Pressable>
              ) : <View style={{ width: 9, height: 9, borderRadius: 5, marginRight: 9, backgroundColor: NO_TAG_COLOR }} />}
              <Text numberOfLines={1} style={cjk(g.tag ? 600 : 500, 15, { flex: 1, color: g.tag ? titleColor(c) : C.sub })}>{g.tag ?? t.noTag}</Text>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 5, marginLeft: 18 }}>
              <Text style={[T.time, { color: C.sub, marginRight: 4 }]}>{when} · {t.nNotes(g.notes.length)}</Text>
              {pills.map((k) => {
                const pc = pillColors(k, false)
                return (
                  <View key={k} style={{ borderRadius: 9, paddingVertical: 2, paddingHorizontal: 8, backgroundColor: pc.bg }}>
                    <Text style={font(500, 10, { color: pc.fg })}>{t.statusCount(k, g.counts[k])}</Text>
                  </View>
                )
              })}
            </View>
          </View>
        )
        return (
          <Glass key={g.id} radius={26} style={{ paddingTop: 18, paddingBottom: 12, paddingHorizontal: 20 }}>
            {h.selected ? (
              <Pressable onPress={() => h.onToggleSession(g)} accessibilityRole="button" style={web}>{header}</Pressable>
            ) : header}
            <View style={{ height: 1, backgroundColor: C.line, marginTop: 14, marginBottom: 4 }} />
            {g.notes.map((n) => (
              <Animated.View key={n.id} exiting={OUT}>
                <NewRow on={n.id === h.lastAdded}>
                  <Swipeable note={n} h={h}>
                    <View style={{ flexDirection: "row", gap: 14, paddingVertical: 8 }}>
                      <Text style={[T.time, { paddingTop: 3, width: 34 }]}>{hhmm(n.created)}</Text>
                      <View style={{ flex: 1 }}>
                        <Body note={n} size={14.5} h={h} />
                        <QuickTags note={n} h={h} />
                      </View>
                    </View>
                  </Swipeable>
                </NewRow>
              </Animated.View>
            ))}
          </Glass>
        )
      })}
      <TagColorPopover tag={pick?.tag ?? null} at={pick?.at ?? null} onClose={() => setPick(null)} />
    </View>
  )
}

// ---- Chat ----
export function DayChat({ sessions, h, empty }: { sessions: Session[]; h: RowHandlers; empty: string }) {
  const winW = useWindowDimensions().width
  if (!sessions.length) return <EmptyPanel text={empty} />
  const last = sessions[sessions.length - 1].notes.at(-1)!.id
  // wide web: bubbles may take most of the (wider) column; phones keep the narrow chat bubble
  const bubbleMax = Platform.OS === "web" && winW >= 840 ? 560 : 270
  return (
    <View style={{ paddingHorizontal: 2 }}>
      {sessions.map((s) => (
        <View key={s.id}>
          <Text style={[T.time, { textAlign: "center", marginTop: 14, marginBottom: 6 }]}>{hhmm(s.start)}</Text>
          {s.notes.map((n) => {
            const dark = n.id === last
            return (
              <Animated.View key={n.id} exiting={OUT}>
              <SlideIn on={n.id === h.lastAdded} style={{ marginVertical: 7, alignItems: "flex-end" }}>
                <Swipeable note={n} h={h}>
                  <Glass dark={dark} radius={20} style={{ maxWidth: bubbleMax, paddingVertical: 10, paddingHorizontal: 16 }}>
                    <Body note={n} dark={dark} size={14.5} h={h} />
                    <QuickTags note={n} h={h} dark={dark} />
                  </Glass>
                </Swipeable>
              </SlideIn>
              </Animated.View>
            )
          })}
        </View>
      ))}
    </View>
  )
}

export function useDaySessionOpen(sessions: Session[], wanted?: string | null) {
  const [open, setOpen] = useState<string | null>(null)
  const latest = sessions.at(-1)?.id ?? null
  const key = sessions.map((s) => s.id).join(",")
  useEffect(() => setOpen(wanted && sessions.some((s) => s.id === wanted) ? wanted : latest), [key, wanted]) // eslint-disable-line react-hooks/exhaustive-deps
  return [open, setOpen] as const
}
