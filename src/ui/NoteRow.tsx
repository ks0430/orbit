/** what a finger or the mouse does with a note, in every view: swipe left = its tray, swipe right = done. With a mouse
 *  three icons show at the right while it is over the note. A long press is left to the system: it selects text. */
import { createContext, memo, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, View, type StyleProp, type ViewInstance, type ViewStyle } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated"
import { useT } from "../lib/lang"
import type { Note } from "../lib/notes"
import { HOLD, hintAt, PULL, pull, release, SLOP } from "../lib/swipe"
import { statusOn } from "../lib/themes"
import type { Place } from "../lib/tray"
import { useDims } from "./compact"
import { Icon } from "./Icon"
import { tip, type TrayHandlers } from "./NoteTray"
import { useTheme } from "./ThemeProvider"
import { CLIP, EDGE, NO_RING } from "./theme"

const web = Platform.OS === "web"

export type SwipeHandlers = TrayHandlers & {
  /** select mode (bulk delete): null = off; no swiping then */
  selected: Set<string> | null
  /** done, or no status if it was done already */
  onDone: (n: Note) => void
  /** phones with a screen reader on: there is no swiping, so every note shows a "…" button */
  reader: boolean
}

/** while swiping: how far down the hints sit, and whether the note was done when it began */
type Hint = { top: number; done: boolean } | null
type Ctx = { note: Note; h: SwipeHandlers; place: Place; x: SharedValue<number>; hint: Hint; height: { current: number } }
const C = createContext<Ctx | null>(null)

/** the part of a row that listens (the tray below it does not: its tags scroll sideways) */
export function SwipeRow({ note, h, place, children, style }: { note: Note; h: SwipeHandlers; place: Place; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const x = useSharedValue(0), since = useSharedValue(0), on = useSharedValue(false)
  const [hint, setHint] = useState<Hint>(null)
  const height = useRef(0), row = useRef(0)
  const start = (y: number) => setHint({ top: hintAt(y - (row.current - height.current) / 2, height.current), done: note.status === "done" })
  const end = (what: "tray" | "done" | null) => {
    const mine = h.tray === place.key
    if (what) h.setTray(what === "tray" && !mine ? place.key : null)
    if (what === "done") h.onDone(note)
  }
  const gone = () => setHint(null)
  const pan = Gesture.Pan().activeOffsetX([-SLOP, SLOP]).failOffsetY([-12, 12])
    .onTouchesDown(() => { since.value = Date.now(); on.value = false })
    // a finger that rested first is selecting text: moving on changes the selection, not the note
    .onTouchesMove((_, m) => { if (!on.value && Date.now() - since.value > HOLD) m.fail() })
    .onStart((e) => { on.value = true; runOnJS(start)(e.y) })
    .onUpdate((e) => { x.value = pull(e.translationX) })
    .onEnd((e, ok) => { if (ok) runOnJS(end)(release(e.translationX)) })
    .onFinalize(() => {
      if (!on.value) return
      on.value = false
      x.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(gone)() })
    })
  const body = <View {...({ dataSet: { note: note.id } } as object)} onLayout={(e) => { row.current = e.nativeEvent.layout.height }} style={style}>{children}</View>
  return (
    <C.Provider value={{ note, h, place, x, hint, height }}>
      {h.selected ? body : <GestureDetector gesture={pan} touchAction="pan-y" userSelect="auto">{body}</GestureDetector>}
    </C.Provider>
  )
}

/** the words, which move with the finger. `clip` = they slide under the timeline at the left
 *  (and at the right up to the page's edge, or this far); a chat bubble moves whole */
export function Words({ children, clip, style, acts }: { children: ReactNode; clip?: boolean | number; style?: StyleProp<ViewStyle>; /** where the mouse icons go */ acts?: "left" | number }) {
  const c = useContext(C)
  const th = useTheme()
  const x = c?.x
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x ? x.value : 0 }] }))
  const over = typeof clip === "number" ? clip : th.surface === "glass" ? 12 : EDGE
  const words = <Animated.View style={st}>{children}</Animated.View>
  return (
    <View style={style} onLayout={(e) => { if (c) c.height.current = e.nativeEvent.layout.height }}>
      {clip ? <View style={[CLIP, { marginLeft: -4, paddingLeft: 4, marginRight: -over, paddingRight: over, marginVertical: -3, paddingVertical: 3 }]}>{words}</View> : words}
      {c?.hint && <Hints x={c.x} {...c.hint} />}
      {c && acts != null && !c.h.selected && (web ? c.h.tray !== c.place.key && <Acts note={c.note} h={c.h} place={c.place} at={acts} /> : c.h.reader && <More c={c} />)}
    </View>
  )
}

/** behind the words: a grey … at the right, a green tick at the left (an arrow back when the note is done already) */
function Hints({ x, top, done }: { x: SharedValue<number>; top: number; done: boolean }) {
  const th = useTheme()
  const grow = (p: number) => { "worklet"; const q = Math.max(0, Math.min(1, p / PULL)); return { opacity: q * q, transform: [{ scale: 0.6 + 0.4 * q }] } }
  const left = useAnimatedStyle(() => grow(-x.value)), right = useAnimatedStyle(() => grow(x.value))
  const box = { position: "absolute", top: top - 18, width: 36, height: 36, alignItems: "center", justifyContent: "center" } as const
  return (
    <>
      <Animated.View pointerEvents="none" style={[box, { right: -2 }, left]}><Icon name="more" size={20} sw={1.76} color={th.sub} /></Animated.View>
      <Animated.View pointerEvents="none" style={[box, { left: -1 }, right]}>
        {done ? <Icon name="undo" size={20} sw={1.6} color={th.sub} /> : <Icon name="check" size={22} sw={2} color={statusOn("done", th).moon} />}
      </Animated.View>
    </>
  )
}

const More = ({ c }: { c: Ctx }) => {
  const { t } = useT()
  const th = useTheme()
  return (
    <Pressable onPress={() => c.h.setTray(c.h.tray === c.place.key ? null : c.place.key)} accessibilityRole="button" accessibilityLabel={t.more} accessibilityState={{ expanded: c.h.tray === c.place.key }}
      style={{ position: "absolute", right: -10, top: -12, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      <Icon name="more" size={18} color={th.sub} />
    </Pressable>
  )
}

/** web: Done · Edit · …, shown by CSS (app/_layout) while the mouse is over the note or a key has put the focus here. Never over
 *  the words: when they reach that far the icons move out to the free space at the right, or into the gap under the note */
const Acts = memo(function Acts({ note, h, place, at }: { note: Note; h: SwipeHandlers; place: Place; at: "left" | number }) {
  const { t } = useT()
  const th = useTheme()
  const { phone } = useDims()
  const me = useRef<ViewInstance>(null)
  const W = phone ? 28 : 36
  const [spot, setSpot] = useState<"in" | "gap" | number>("in")
  useEffect(() => {
    const el = me.current as unknown as HTMLElement | null, row = el?.closest<HTMLElement>("[data-note]"), col = el?.parentElement
    if (!el || !row || !col || at === "left") return
    const look = () => {
      const c = col.getBoundingClientRect(), r = row.getBoundingClientRect()
      const left = c.right - 3 * W - 4, top = c.top + at + 5, bottom = top + 22
      const walk = document.createTreeWalker(col.firstElementChild!, NodeFilter.SHOW_TEXT), range = document.createRange()
      let hit = false
      for (let n = walk.nextNode(); n && !hit; n = walk.nextNode()) {
        range.selectNodeContents(n)
        for (const b of range.getClientRects()) if (b.width && b.right + 8 > left && b.top < bottom && b.bottom > top) hit = true
      }
      const page = row.closest("[data-scroller]")?.getBoundingClientRect().right ?? 0
      setSpot(!hit ? "in" : page - r.right >= 3 * W + 8 ? -(r.right - c.right) - 3 * W - 4 : "gap")
    }
    row.addEventListener("mouseenter", look)
    el.addEventListener("focusin", look)
    return () => { row.removeEventListener("mouseenter", look); el.removeEventListener("focusin", look) }
  }, [at, W])
  const done = note.status === "done"
  const btn = (icon: "done" | "undo" | "edit" | "more", label: string, onPress: () => void) => (
    <Pressable {...tip(label)} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed, hovered }: any) => [{ width: W, height: spot === "gap" ? 26 : 32, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.4 : hovered ? 1 : 0.9 }, NO_RING]}>
      <Icon name={icon} size={17} sw={icon === "more" ? 1.76 : 1.5} color={th.sub} />
    </Pressable>
  )
  return (
    <View ref={me} {...({ dataSet: { acts: "1" } } as object)} style={[{ position: "absolute", flexDirection: "row", zIndex: 3 },
      at === "left" ? { right: "100%", marginRight: 6, top: 5 } : spot === "gap" ? { right: -4, top: "100%" } : { top: at, right: spot === "in" ? -4 : spot }]}>
      {btn(done ? "undo" : "done", done ? t.markUndone : t.markDone, () => h.onDone(note))}
      {btn("edit", t.edit, () => h.onEdit(note))}
      {btn("more", t.more, () => h.setTray(place.key))}
    </View>
  )
})
