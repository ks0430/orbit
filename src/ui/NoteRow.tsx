/** what a finger or the mouse does with a note, in every view: swipe left = its options (the strip above the writing box,
 *  ui/NoteTray; on phones a sheet from the bottom, ui/NoteSheet), swipe right = done. A mouse dragged left opens them too (to the right it selects text, as anywhere), and
 *  three icons show beside the note while it is over it. A long press is left to the system: it selects text.
 *  With "Long press" (lib/trayPref, the usual way) the options open with a long press anywhere on the note instead, its
 *  words too (a finger selects no text then: the options' Copy copies the note; the mouse still selects by dragging); a
 *  swipe or a drag to the left does nothing then. */
import { createContext, memo, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, View, type StyleProp, type ViewInstance, type ViewStyle } from "react-native"
import { Gesture, GestureDetector, PointerType } from "react-native-gesture-handler"
import Animated, { Easing, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated"
import { useT } from "../lib/lang"
import type { Note } from "../lib/notes"
import { drag, HOLD, hintAt, LONG, PULL, pull, release, SLOP, strayed } from "../lib/swipe"
import { ACCENT, alpha, statusOn } from "../lib/themes"
import type { Place } from "../lib/tray"
import { useDims } from "./compact"
import { Icon } from "./Icon"
import { SOLID, wasSolid } from "./hold"
import { tip, TRAY_MS, type TrayHandlers } from "./NoteTray"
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
  /** the options open with a long press on an empty part of the note, not with a swipe left */
  press: boolean
  /** the note just opened from elsewhere (All, Week, Month, Files, a search hit, a trace): it is tinted for a moment so
   *  the eye finds it. `at` tells two openings of the same note apart */
  flash?: { id: string; at: number } | null
  /** apps: the flashed note's row, once drawn (the page scrolls it into sight; the web finds it by data-note) */
  onFlashRow?: (row: ViewInstance | null) => void
}

/** while swiping: how far down the hints sit, and whether the note was done when it began */
type Hint = { top: number; done: boolean } | null
type Ctx = { note: Note; h: SwipeHandlers; place: Place; x: SharedValue<number>; hint: Hint; height: { current: number }; /** opens the note's options */ open: () => void }
const C = createContext<Ctx | null>(null)

/** the part of a row that listens. `bubble` = a chat bubble with corners this round: the tint it gets while its options
 *  are open goes around it (a row has room of its own above and below its words) */
export function SwipeRow({ note, h, place, children, style, bubble }: { note: Note; h: SwipeHandlers; place: Place; children: ReactNode; style?: StyleProp<ViewStyle>; bubble?: number }) {
  const x = useSharedValue(0), since = useSharedValue(0), on = useSharedValue(false)
  const [hint, setHint] = useState<Hint>(null)
  const height = useRef(0), row = useRef(0)
  const me = useRef<ViewInstance>(null)
  const press = h.press
  const mine = h.tray === place.key
  const start = (y: number) => setHint({ top: hintAt(y - (row.current - height.current) / 2, height.current), done: note.status === "done" })
  // the row itself goes along: the strip stands clear of it
  const show = useRef(() => {})
  show.current = () => h.setTray(place, note, me.current)
  const open = useCallback(() => show.current(), [])
  const end = (what: "tray" | "done" | null) => {
    if (what === "tray" && !mine) open()
    else if (what) h.setTray(null)
    if (what === "done") h.onDone(note)
  }
  const gone = () => setHint(null)
  const back = () => { x.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(gone)() }) }
  useMouseDrag(me, !h.selected && !press, { start, move: (dx) => { x.value = pull(Math.min(dx, 0)) }, end: (dx) => { if (dx != null && release(dx) === "tray") end("tray"); back() } })
  const hold = useHold(me, !h.selected && press, () => { if (!mine) open() })
  // with the long press only a swipe to the right is the note's: one to the left is given up at once
  const pan = (press ? Gesture.Pan().activeOffsetX(SLOP).failOffsetX(-SLOP) : Gesture.Pan().activeOffsetX([-SLOP, SLOP])).failOffsetY([-12, 12])
    .onTouchesDown(() => { since.value = Date.now(); on.value = false })
    // a finger that rested first is selecting text: moving on changes the selection, not the note
    // the mouse has its own rules: useMouseDrag
    .onTouchesMove((e, m) => { if (e.pointerType === PointerType.MOUSE || (!on.value && Date.now() - since.value > HOLD)) m.fail() })
    .onStart((e) => { on.value = true; runOnJS(start)(e.y) })
    .onUpdate((e) => { x.value = pull(press ? Math.max(e.translationX, 0) : e.translationX) })
    .onEnd((e, ok) => { if (ok) runOnJS(end)(release(e.translationX, press)) })
    .onFinalize(() => {
      if (!on.value) return
      on.value = false
      x.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }, (done) => { if (done) runOnJS(gone)() })
    })
  const body = (
    <View ref={me} {...({ dataSet: { note: note.id } } as object)} {...hold} onLayout={(e) => { row.current = e.nativeEvent.layout.height }} style={style}>
      {!bubble && h.flash?.id === note.id && <Flash key={h.flash.at} onRow={() => h.onFlashRow?.(me.current)} />}
      <Picked on={mine} bubble={bubble} />
      {children}
      {/* a bubble is opaque: its wash lies over it */}
      {!!bubble && h.flash?.id === note.id && <Flash key={h.flash.at} bubble={bubble} onRow={() => h.onFlashRow?.(me.current)} />}
    </View>
  )
  return (
    <C.Provider value={{ note, h, place, x, hint, height, open }}>
      {h.selected ? body : <GestureDetector gesture={pan} touchAction="pan-y" userSelect="auto">{body}</GestureDetector>}
    </C.Provider>
  )
}

/** the note whose options are open: a soft tint behind all of it, so it is clear which note they belong to */
function Picked({ on, bubble }: { on: boolean; bubble?: number }) {
  const [mounted, setMounted] = useState(false)
  if (on && !mounted) setMounted(true)
  return mounted ? <Tint on={on} bubble={bubble} gone={() => setMounted(false)} /> : null
}
function Tint({ on, bubble, gone }: { on: boolean; bubble?: number; gone: () => void }) {
  const th = useTheme()
  const o = useSharedValue(0)
  useEffect(() => {
    o.value = withTiming(on ? 1 : 0, { duration: TRAY_MS, easing: Easing.out(Easing.cubic) }, (done) => { if (done && !on) runOnJS(gone)() })
  }, [on]) // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  const y = bubble ? PICK : 2
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", left: -PICK, right: -PICK, top: -y, bottom: -y, borderRadius: bubble ? bubble + PICK : 16, backgroundColor: alpha(th.ink, th.dark ? 0.1 : bubble ? 0.07 : 0.05) }, st]} />
}
/** the note just opened onto its day: a soft wash behind it (the picked note's tint, a little stronger; Classic: a light
 *  accent wash), there from the first frame, held 1.5 s, gone over 0.8 s. A plain fade, so also under reduced motion */
function Flash({ bubble, onRow }: { bubble?: number; onRow: () => void }) {
  const th = useTheme()
  const o = useSharedValue(1)
  useEffect(() => {
    onRow()
    o.value = withDelay(1500, withTiming(0, { duration: 800, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }, undefined), ReduceMotion.Never)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const st = useAnimatedStyle(() => ({ opacity: o.value }))
  const wash = bubble ? alpha(ACCENT[0], 0.2) : th.classic ? alpha(ACCENT[0], th.dark ? 0.2 : 0.13) : alpha(th.ink, th.dark ? 0.14 : 0.08)
  const at = bubble ? { left: 0, right: 0, top: 0, bottom: 0, borderRadius: bubble } : { left: -PICK, right: -PICK, top: -2, bottom: -2, borderRadius: 16 }
  return <Animated.View pointerEvents="none" {...({ dataSet: { flash: "1" } } as object)} style={[{ position: "absolute", backgroundColor: wash }, at, st]} />
}
/** how far the tint reaches past the note */
export const PICK = 6

/** web: what a long press takes for something of its own inside a note (never empty) */
const SOLID_AT = "a,button,input,textarea,[role=link],[role=button],[role=checkbox]:not([data-todo]),[role=radio],[role=switch],[data-solid],[data-acts],[data-file]"
/** web: may a long press here open the note's options? Anywhere on the note, its words too, but not on a button, a
 *  link, a box to tick, a chip, or one of its pictures and files (a tap opens those) */
function holdsAt(row: HTMLElement, target: Element | null): boolean {
  if (!target || !row.contains(target)) return false
  const solid = target.closest(SOLID_AT)
  return !(solid && solid !== row && row.contains(solid))
}

let haptics: { impactAsync?: (style?: any) => Promise<void> } | null | undefined
/** apps: a light tap in the hand when the long press takes (only where the module is in the build) */
function buzz() {
  if (web) return
  try {
    if (haptics === undefined) haptics = require("expo-haptics")
    haptics?.impactAsync?.("light")?.catch?.(() => {})
  } catch { haptics = null }
}

/** a long press on the note opens its options: held for LONG without moving. A scroll, a move (the mouse selecting
 *  text), letting go or a second finger ends it. Web: the mouse too, held down the same way. Returns what the row needs
 *  in the apps (there the touch says on its way up whether it began on something to tap, ui/hold) */
function useHold(ref: { current: ViewInstance | null }, enabled: boolean, open: () => void): object | null {
  const act = useRef(open)
  act.current = open
  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null
    if (!web || !enabled || !el) return
    let timer: ReturnType<typeof setTimeout> | null = null, from: { x: number; y: number } | null = null, fired = false, select = ""
    const reset = () => {
      if (timer) clearTimeout(timer)
      timer = from = null
      if (fired) { el.style.userSelect = select; (el.style as any).webkitUserSelect = select }
      fired = false
      window.removeEventListener("mousemove", mouseMove, true)
      window.removeEventListener("mouseup", mouseUp, true)
      window.removeEventListener("scroll", stray, true)
      window.removeEventListener("blur", stray)
    }
    /** before it has taken: a scroll, or the window is left */
    const stray = () => { if (!fired) reset() }
    // what follows the long press belongs to it: the click must not close the strip again (or open a link, fold a note),
    // and a phone's browser must not bring its own menu
    const eat = (ms: number) => {
      const stop = (c: Event) => { c.preventDefault(); c.stopImmediatePropagation(); done() }
      const done = () => { window.removeEventListener("click", stop, true); window.removeEventListener("contextmenu", stop, true) }
      window.addEventListener("click", stop, true)
      window.addEventListener("contextmenu", stop, true)
      setTimeout(done, ms)
    }
    const begin = (x: number, y: number, target: Element | null) => {
      reset()
      if (!holdsAt(el, target)) return false
      from = { x, y }
      timer = setTimeout(() => {
        timer = null
        fired = true
        // nothing is selected by a press that opened the options (a phone's browser would pick the nearest word)
        select = el.style.userSelect
        el.style.userSelect = (el.style as any).webkitUserSelect = "none"
        window.getSelection()?.removeAllRanges()
        act.current()
      }, LONG)
      window.addEventListener("scroll", stray, true)
      window.addEventListener("blur", stray)
      return true
    }
    const end = (ms: number) => { const took = fired; reset(); if (took) eat(ms) }
    const mouseMove = (e: MouseEvent) => { if (from && !fired && (!(e.buttons & 1) || strayed(e.clientX - from.x, e.clientY - from.y))) reset() }
    const mouseUp = () => end(0)
    const mouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || e.detail > 1 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return
      if (!begin(e.clientX, e.clientY, e.target as Element)) return
      window.addEventListener("mousemove", mouseMove, true)
      window.addEventListener("mouseup", mouseUp, true)
    }
    const touchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return reset()
      begin(e.touches[0].clientX, e.touches[0].clientY, e.target as Element)
    }
    const touchMove = (e: TouchEvent) => { const t = e.touches[0]; if (from && !fired && (!t || e.touches.length > 1 || strayed(t.clientX - from.x, t.clientY - from.y))) reset() }
    const touchEnd = () => end(400)
    el.addEventListener("mousedown", mouseDown)
    el.addEventListener("touchstart", touchStart, { passive: true })
    el.addEventListener("touchmove", touchMove, { passive: true })
    el.addEventListener("touchend", touchEnd)
    el.addEventListener("touchcancel", touchEnd)
    return () => {
      reset()
      el.removeEventListener("mousedown", mouseDown)
      el.removeEventListener("touchstart", touchStart)
      el.removeEventListener("touchmove", touchMove)
      el.removeEventListener("touchend", touchEnd)
      el.removeEventListener("touchcancel", touchEnd)
    }
  }, [ref, enabled])

  // apps
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), from = useRef({ x: 0, y: 0 })
  const quit = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }
  useEffect(() => quit, [])
  if (web || !enabled) return null
  return {
    onTouchStart: (e: any) => {
      quit()
      const n = e.nativeEvent
      if (n.touches?.length > 1 || wasSolid(e)) return
      from.current = { x: n.pageX, y: n.pageY }
      timer.current = setTimeout(() => { timer.current = null; buzz(); act.current() }, LONG)
    },
    onTouchMove: (e: any) => { const n = e.nativeEvent; if (timer.current && (n.touches?.length > 1 || strayed(n.pageX - from.current.x, n.pageY - from.current.y))) quit() },
    onTouchEnd: quit,
    onTouchCancel: quit,
  }
}

type Drag = { start: (y: number) => void; move: (dx: number) => void; /** null = given up */ end: (dx: number | null) => void }

/** web: drag a note to the left with the mouse. Until it has clearly gone left the browser is free to select text, and it
 *  keeps the mouse when the drag goes right, up or down, when the button was held still first, or on a double click */
function useMouseDrag(ref: { current: ViewInstance | null }, enabled: boolean, on: Drag) {
  const act = useRef(on)
  act.current = on
  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null
    if (!web || !enabled || !el) return
    let from: { x: number; y: number; t: number } | null = null, active = false
    const root = document.documentElement
    const stop = (dx: number | null) => {
      const was = active
      from = null
      active = false
      window.removeEventListener("mousemove", move, true)
      window.removeEventListener("mouseup", up, true)
      window.removeEventListener("keydown", esc, true)
      window.removeEventListener("blur", lost)
      if (!was) return
      root.removeAttribute("data-dragging")
      act.current.end(dx)
    }
    const move = (e: MouseEvent) => {
      if (!from) return
      if (!(e.buttons & 1)) return stop(null)
      const dx = e.clientX - from.x
      if (!active) {
        const what = drag(dx, e.clientY - from.y, Date.now() - from.t)
        if (what === "text") return stop(null)
        if (what === "wait") return
        active = true
        root.setAttribute("data-dragging", "1")
        window.getSelection()?.removeAllRanges() // the few letters passed on the way
        act.current.start(from.y - el.getBoundingClientRect().top)
      }
      e.preventDefault()
      act.current.move(dx)
    }
    const up = (e: MouseEvent) => {
      if (active) {
        // the click that follows belongs to the drag: it must not open a link, fold a note or close the tray again
        const eat = (c: MouseEvent) => { c.preventDefault(); c.stopImmediatePropagation() }
        window.addEventListener("click", eat, true)
        setTimeout(() => window.removeEventListener("click", eat, true))
      }
      stop(from && e.clientX - from.x)
    }
    const esc = (e: KeyboardEvent) => { if (active && e.key === "Escape") { e.stopImmediatePropagation(); stop(null) } }
    const lost = () => stop(null)
    const down = (e: MouseEvent) => {
      if (e.button !== 0 || e.detail > 1 || e.shiftKey || e.ctrlKey || e.metaKey || (e.target as Element).closest?.("[data-acts]")) return
      from = { x: e.clientX, y: e.clientY, t: Date.now() }
      window.addEventListener("mousemove", move, true)
      window.addEventListener("mouseup", up, true)
      window.addEventListener("keydown", esc, true)
      window.addEventListener("blur", lost)
    }
    // words selected earlier would be picked up and carried off by the browser
    const carry = (e: DragEvent) => { if (from) e.preventDefault() }
    el.addEventListener("mousedown", down)
    el.addEventListener("dragstart", carry)
    return () => { stop(null); el.removeEventListener("mousedown", down); el.removeEventListener("dragstart", carry) }
  }, [ref, enabled])
}

/** the words, which move with the finger. `clip` = they slide under the timeline at the left
 *  (and at the right up to the page's edge, or this far); a chat bubble moves whole */
export function Words({ children, clip, style, acts, beside }: { children: ReactNode; clip?: boolean | number; style?: StyleProp<ViewStyle>; /** where the mouse icons go */ acts?: "left" | number; /** "left": what already stands at the left of the words, in px (a bubble's time) */ beside?: number }) {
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
      {c && acts != null && !c.h.selected && (web ? c.h.tray !== c.place.key && <Acts note={c.note} h={c.h} open={c.open} at={acts} beside={beside} /> : c.h.reader && <More c={c} />)}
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
    <Pressable {...SOLID} onPress={() => (c.h.tray === c.place.key ? c.h.setTray(null) : c.open())} accessibilityRole="button" accessibilityLabel={t.more} accessibilityState={{ expanded: c.h.tray === c.place.key }}
      style={{ position: "absolute", right: -10, top: -12, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      <Icon name="more" size={18} color={th.sub} />
    </Pressable>
  )
}

/** web: Done · Edit · …, shown by CSS (app/_layout) while the mouse is over the note (and a moment longer, to get here) or a key has put the focus here. Never over
 *  the words: when they reach that far the icons move out to the free space at the right, or into the gap under the note */
const Acts = memo(function Acts({ note, h, open, at, beside = 0 }: { note: Note; h: SwipeHandlers; open: () => void; at: "left" | number; beside?: number }) {
  const { t } = useT()
  const th = useTheme()
  const { phone } = useDims()
  const me = useRef<ViewInstance>(null)
  const W = phone ? 28 : 36
  const N = 4 // buttons: done, edit, delete, more
  const [spot, setSpot] = useState<"in" | "gap" | number>("in")
  useEffect(() => {
    const el = me.current as unknown as HTMLElement | null, row = el?.closest<HTMLElement>("[data-note]"), col = el?.parentElement
    if (!el || !row || !col || at === "left") return
    const look = () => {
      const c = col.getBoundingClientRect(), r = row.getBoundingClientRect()
      const left = c.right - N * W - 4, top = c.top + at + 5, bottom = top + 22
      const walk = document.createTreeWalker(col.firstElementChild!, NodeFilter.SHOW_TEXT), range = document.createRange()
      let hit = false
      for (let n = walk.nextNode(); n && !hit; n = walk.nextNode()) {
        range.selectNodeContents(n)
        for (const b of range.getClientRects()) if (b.width && b.right + 8 > left && b.top < bottom && b.bottom > top) hit = true
      }
      const page = row.closest("[data-scroller]")?.getBoundingClientRect().right ?? 0
      setSpot(!hit ? "in" : page - r.right >= N * W + 8 ? -(r.right - c.right) - N * W - 4 : "gap")
    }
    row.addEventListener("mouseenter", look)
    el.addEventListener("focusin", look)
    return () => { row.removeEventListener("mouseenter", look); el.removeEventListener("focusin", look) }
  }, [at, W])
  const done = note.status === "done"
  /** the bin turns the danger colour only under the mouse; a delete can be undone from its toast */
  const btn = (icon: "done" | "undo" | "edit" | "trash" | "more", label: string, onPress: () => void) => (
    <Pressable {...tip(label)} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed, hovered }: any) => [{ width: W, height: spot === "gap" ? 26 : 32, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.4 : hovered ? 1 : 0.9 }, NO_RING]}>
      {({ hovered }: any) => <Icon name={icon} size={17} sw={icon === "more" ? 1.76 : 1.5} color={icon === "trash" && hovered ? th.danger : th.sub} />}
    </Pressable>
  )
  return (
    <View ref={me} {...({ dataSet: { acts: "1" } } as object)} style={[{ position: "absolute", flexDirection: "row", zIndex: 3 },
      at === "left" ? { right: "100%", paddingRight: 6 + beside, top: 0, paddingVertical: 5 } : spot === "gap" ? { right: -4, top: "100%" } : { top: at, right: spot === "in" ? -4 : spot }]}>
      {btn(done ? "undo" : "done", done ? t.markUndone : t.markDone, () => h.onDone(note))}
      {btn("edit", t.edit, () => h.onEdit(note))}
      {btn("trash", t.delete, () => h.onDelete(note))}
      {btn("more", t.more, open)}
    </View>
  )
})
