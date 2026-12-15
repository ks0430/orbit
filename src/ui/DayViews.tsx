/** Timeline · Day: List (thin line + dots), Sessions (glass cards that spring open), Chat (bubbles) */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Enter } from "./Enter"
import { Platform, Pressable, Text, View } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, {
  Easing, FadeIn, FadeOut, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming,
} from "react-native-reanimated"
import { useT } from "../lib/lang"
import { hhmm, parseTags, stripTrailingTags, type Note, type Session } from "../lib/notes"
import { DarkVeil, Glass } from "./Glass"
import { Icon } from "./Icon"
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
  onToggleSession: (s: Session) => void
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

export function Chip({ label, dark }: { label: string; dark?: boolean }) {
  return (
    <View style={{ marginLeft: 6 }}>
      <Glass dark={dark} radius={14} shadow={!dark} style={{ paddingVertical: dark ? 4 : 3, paddingHorizontal: dark ? 11 : 10 }}>
        <Text style={inter(500, 11, { color: dark ? "#fff" : C.text })}>{label}</Text>
      </Glass>
    </View>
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
      <Pressable onPress={() => h.onToggle(note)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={stripTrailingTags(note.body).slice(0, 60)}>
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
function Body({ note, strong, dark, size = 15 }: { note: Note; strong?: boolean; dark?: boolean; size?: number }) {
  const tags = parseTags(note.body)
  const text = stripTrailingTags(note.body)
  const trailing = tags.filter((t) => !text.includes(`#${t}`))
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", flexShrink: 1 }}>
      <Text selectable style={cjk(strong ? 500 : dark ? 300 : 400, size, { lineHeight: size * 1.5, color: dark ? "#fff" : C.text, flexShrink: 1 })}>{text}</Text>
      {trailing.map((t) => <Chip key={t} label={t} dark={strong && !dark} />)}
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
                  <Body note={n} strong={last} />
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

const range = (s: Session) => `${hhmm(s.start)} – ${hhmm(s.end)} · ${s.notes.length}`

export function DaySessions({ sessions, h, open, setOpen, empty }: {
  sessions: Session[]; h: RowHandlers; open: string | null; setOpen: (id: string | null) => void; empty: string
}) {
  const { t } = useT()
  if (!sessions.length) return <EmptyPanel text={empty} />
  return (
    <View style={{ gap: 12 }}>
      {sessions.map((s) => {
        const isOpen = s.id === open
        return (
          <View key={s.id}>
            <Pressable onPress={() => { if (h.selected) { h.onToggleSession(s); setOpen(s.id) } else setOpen(isOpen ? null : s.id) }}
              accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : undefined}>
              <Glass radius={26} style={{ paddingVertical: 18, paddingHorizontal: 20 }}>
                <DarkVeil on={isOpen} radius={26} />
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={cjk(600, 15, { color: isOpen ? "#fff" : C.text })}>{s.title === "Untitled" ? t.untitled : s.title}</Text>
                    <Text style={[T.time, { marginTop: 4, color: isOpen ? C.darkSub : C.sub }]}>{range(s)}</Text>
                  </View>
                  <Icon name={isOpen ? "down" : "chev"} size={14} color={isOpen ? C.darkSub : C.sub} />
                </View>
                <Reveal open={isOpen}>
                  <View>
                    <View style={{ height: 1, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 14, marginBottom: 4 }} />
                    {s.notes.map((n) => (
                      <Animated.View key={n.id} exiting={OUT}>
                      <NewRow on={n.id === h.lastAdded}>
                      <Swipeable note={n} h={h} dark>
                        <View style={{ flexDirection: "row", gap: 14, paddingVertical: 8 }}>
                          <Text style={[T.time, { color: C.darkSub, paddingTop: 3 }]}>{hhmm(n.created)}</Text>
                          <View style={{ flex: 1 }}>
                            <Body note={n} dark size={14.5} strong={false} />
                            <QuickTags note={n} h={h} dark />
                          </View>
                        </View>
                      </Swipeable>
                      </NewRow>
                      </Animated.View>
                    ))}
                  </View>
                </Reveal>
              </Glass>
            </Pressable>
          </View>
        )
      })}
    </View>
  )
}

// ---- Chat ----
export function DayChat({ sessions, h, empty }: { sessions: Session[]; h: RowHandlers; empty: string }) {
  if (!sessions.length) return <EmptyPanel text={empty} />
  const last = sessions[sessions.length - 1].notes.at(-1)!.id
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
                  <Glass dark={dark} radius={20} style={{ maxWidth: 270, paddingVertical: 10, paddingHorizontal: 16 }}>
                    <Body note={n} dark={dark} size={14.5} />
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
