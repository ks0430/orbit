/** The quest map (EV0-149): one book = one big map. Drag moves it, the wheel, a pinch and the buttons zoom.
 *  - the camera (x, y, log of the zoom) is three shared values. What is drawn is one drawing for a camera that stood still
 *    (lib/questDraw: a few big paths and an icon for each quest in sight, with some room around the window); while the map
 *    moves only that drawing's transform changes. A drag that ends well inside it draws nothing at all (EV0-154). It is
 *    drawn anew when its edge comes near, and, once the hand has been away for a moment, when the map rests at another zoom
 *    or close to that edge. A new touch puts that off.
 *  - a new drawing waits unseen for two frames, then takes the old one's place, so nothing flickers between them. Both
 *    places stay and are only changed. Apps draw with SVG (Drawing.tsx), the web on a canvas (Drawing.web.tsx).
 *  - what moves by itself (the glow of ready quests, the sparks on their lines, the stars) are CSS animations of small
 *    views: no code runs for them. They rest while the map is moved, when the page is not in front, and with less motion. */
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useReducer, useRef, useState, type ReactNode, type Ref } from "react"
import { PixelRatio, Platform, StyleSheet, Text, View } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDecay, withTiming, type SharedValue } from "react-native-reanimated"
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop, Text as SvgText, Use } from "react-native-svg"
import { useT } from "../../lib/lang"
import { activeWheel } from "../../lib/passiveWheel"
import { between, clouds, drawAhead, drawMap, drawnSize, faceOf, ICON_K, lineWidth, onPixels, outerDash, padFor, past, ringWidth, rollsOn, serves, SOON, stars, type Drawn, type Room } from "../../lib/questDraw"
import { boxOf, minZoom, nameSpots, questAt, UNIT, wholeBox, Z_MAX, type AreaColor, type Book, type Cam, type Quest, type State } from "../../lib/quests"
import { alpha } from "../../lib/themes"
import { wheelFactor } from "../../lib/zoom"
import { useSvgId } from "../Icon"
import { inter } from "../theme"
import { Gradients, gradientsOf, iconName, IconShapes, later, Strokes } from "./Art"
import { CloudPicture, Drawing } from "./Drawing"
import type { QuestIcon } from "./drawings"
import type { QuestLook } from "./look"

const web = Platform.OS === "web"
/** the hand is away this long before the map is drawn for where it rests, in ms */
const QUIET = 140
const SLOWS = 0.994
const LAYER = web ? ({ willChange: "transform" } as object) : null
const FILL = StyleSheet.absoluteFill
/** the web's animations rest while the map moves or a quest is pointed at, without a word to any of them */
const PAUSE = "[data-questmap][data-moving='1'] *,[data-alive]:not([data-alive='']) *{animation-play-state:paused!important}"

export type MapHandle = { go: (c: Cam, ms?: number) => void; zoom: (by: number) => void; cam: () => Cam }
/** a quest was completed: the burst at it, the lines that run on, then (`lit`) the quests they reach */
export type Moment = { id: string; next: string[]; lit: boolean }
type Shared = { x: SharedValue<number>; y: SharedValue<number>; lz: SharedValue<number> }

export const QuestMap = memo(function QuestMap({ book, look, start, alive, still, held, hot, hold, moment, ref, onPick, onEmpty, onRest, children }: {
  book: Book; look: QuestLook; /** where it opens */ start: (room: { w: number; h: number }) => Cam
  /** the page is in front */ alive: boolean; /** less motion */ still: boolean
  /** a finger rests on this quest, or the mouse is over it */ held: (id: string | null) => void
  /** the quest whose needs are shown */ hot: Quest | null
  hold?: ReadonlySet<string>; moment: Moment | null; ref?: Ref<MapHandle>
  onPick: (id: string) => void; onEmpty: () => void
  onRest?: (c: Cam, room: { w: number; h: number }) => void
  /** what stands over the map and follows it: gets the camera */ children?: (c: Shared, room: { w: number; h: number }, at: Cam) => ReactNode
}) {
  const { t } = useT()
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null)
  const x = useSharedValue(0), y = useSharedValue(0), lz = useSharedValue(0)
  /** runs beside them on a way of our own: the end of it is the end of the way, also where one of the three stays as it is */
  const clock = useSharedValue(0)
  const shared = useMemo(() => ({ x, y, lz }), [x, y, lz])
  /** where the map rests (or rested last) */
  const [at, setAt] = useState<Cam | null>(null)
  /** the camera of the newest drawing; `rough` = made while the map moved */
  const [made, setMade] = useState<{ cam: Cam; rough: boolean } | null>(null)
  const drawn = useSharedValue<Cam>({ x: 0, y: 0, z: 1 })
  const size = useSharedValue<Room>({ w: 1, h: 1, pad: 0.3 })
  const limits = useSharedValue({ x0: 0, y0: 0, x1: 0, y1: 0, z0: 0, z1: 1 })
  const [moving, setMoving] = useState(false)

  const camNow = useCallback((): Cam => ({ x: x.value, y: y.value, z: Math.exp(lz.value) }), [x, y, lz])
  const draw = useCallback((cam: Cam, rough: boolean) => { drawn.value = cam; setMade({ cam, rough }) }, [drawn])
  /** what the map waits for: `due` = it came to rest and is not drawn for it yet; `down` = a finger is on it; `goal` = where it is going (a flick, or a way of its own) */
  const wait = useRef<{ due: boolean; down: boolean; goal: Cam | null; timer?: ReturnType<typeof setTimeout> }>({ due: false, down: false, goal: null }).current
  useEffect(() => () => clearTimeout(wait.timer), [wait])
  const madeNow = useRef(made)
  madeNow.current = made
  const settle = useCallback(() => {
    clearTimeout(wait.timer)
    wait.due = false; wait.goal = null
    let c = camNow()
    const m = madeNow.current
    if (m && serves(m.cam, c, size.value)) {
      c = onPixels(m.cam, c, PixelRatio.get())
      x.value = c.x; y.value = c.y; lz.value = Math.log(c.z)
      if (m.rough && !web) draw(m.cam, false)
    } else draw(c, false)
    setAt(c)
    setMoving(false)
  }, [wait, camNow, draw, size, x, y, lz])
  const soon = useCallback(() => { clearTimeout(wait.timer); wait.timer = setTimeout(settle, QUIET) }, [wait, settle])
  const rest = useCallback(() => { wait.due = true; if (!wait.down) soon() }, [wait, soon])
  const finger = useCallback((down: boolean) => { wait.down = down; if (down) clearTimeout(wait.timer); else if (wait.due) soon() }, [wait, soon])
  const moves = useCallback((goal?: Cam) => { clearTimeout(wait.timer); wait.due = false; wait.goal = goal ?? null; setMoving(true) }, [wait])
  /** two fingers left: the map rests, unless it rolls on from them */
  const apart = useCallback(() => { if (!wait.goal) rest() }, [wait, rest])
  const near = useCallback(() => draw(drawAhead(drawn.value, camNow(), size.value, wait.goal), true), [draw, drawn, camNow, size, wait])

  const box = useMemo(() => wholeBox(book), [book]), pad = room && web ? padFor(room.w, room.h, PixelRatio.get()) : 0.3
  useEffect(() => {
    if (!room) return
    limits.value = { x0: box.x0 * UNIT, x1: box.x1 * UNIT, y0: box.y0 * UNIT, y1: box.y1 * UNIT, z0: Math.log(minZoom(book, room)), z1: Math.log(Z_MAX) }
    size.value = { ...room, pad }
  }, [room, box]) // eslint-disable-line react-hooks/exhaustive-deps

  // it opens where the page says, once it knows how big it is
  useEffect(() => {
    if (!room || at) return
    const c = start(room)
    x.value = c.x; y.value = c.y; lz.value = Math.log(c.z)
    draw(c, false)
    setAt(c)
  }, [room]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (at && room) onRest?.(at, room) }, [at, room]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback((c: Cam, ms = 520) => {
    const l = limits.value, to = { x: c.x, y: c.y, lz: Math.max(l.z0, Math.min(l.z1, Math.log(c.z))) }
    moves({ x: to.x, y: to.y, z: Math.exp(to.lz) })
    const how = { duration: ms, easing: Easing.inOut(Easing.cubic) }
    x.value = withTiming(to.x, how)
    y.value = withTiming(to.y, how)
    lz.value = withTiming(to.lz, how)
    clock.value = 0
    clock.value = withTiming(1, how, (done) => { "worklet"; if (done) runOnJS(settle)() })
  }, [x, y, lz, clock, limits, moves, settle])
  /** the hand takes over from a way, or from what rolls on */
  const stop = useCallback(() => { "worklet"; cancelAnimation(x); cancelAnimation(y); cancelAnimation(lz); cancelAnimation(clock) }, [x, y, lz, clock])
  const zoom = useCallback((by: number) => go({ x: x.value, y: y.value, z: Math.exp(lz.value) * by }, 220), [go, x, y, lz])
  useImperativeHandle(ref, () => ({ go, zoom, cam: camNow }), [go, zoom, camNow])

  // the drawing's edge comes near, or it has grown soft: a new one, though the map still moves
  useAnimatedReaction(() => {
    return past(drawn.value, { x: x.value, y: y.value, z: Math.exp(lz.value) }, size.value, SOON)
  }, (on, was) => { if (on && !was) runOnJS(near)() })

  // ---- fingers and the mouse ----
  const hit = useCallback((px: number, py: number, slack: number) => {
    const r = size.value, z = Math.exp(lz.value)
    return questAt(bookRef.current, x.value + (px - r.w / 2) / z, y.value + (py - r.h / 2) / z, slack / z)
  }, [size, x, y, lz])
  const bookRef = useRef(book)
  bookRef.current = book
  const tap = useCallback((px: number, py: number) => { const q = hit(px, py, web ? 8 : 14); if (q) onPick(q.id); else onEmpty() }, [hit, onPick, onEmpty])
  const press = useCallback((px: number, py: number) => { const q = hit(px, py, 16); if (q) { if (wait.due) settle(); held(q.id) } }, [hit, held, wait, settle])
  const release = useCallback(() => held(null), [held])
  const gesture = useMemo(() => {
    const clampX = (v: number) => { "worklet"; const l = limits.value; return Math.max(l.x0, Math.min(l.x1, v)) }
    const clampY = (v: number) => { "worklet"; const l = limits.value; return Math.max(l.y0, Math.min(l.y1, v)) }
    const pan = Gesture.Pan().minDistance(5).averageTouches(true)
      .onBegin(() => { "worklet"; runOnJS(finger)(true) })
      .onFinalize(() => { "worklet"; runOnJS(finger)(false) })
      .onStart(() => { "worklet"; stop(); runOnJS(moves)() })
      .onChange((e) => {
        "worklet"
        const z = Math.exp(lz.value)
        x.value = clampX(x.value - e.changeX / z)
        y.value = clampY(y.value - e.changeY / z)
      })
      .onEnd((e) => {
        "worklet"
        const z = Math.exp(lz.value), l = limits.value, fast = Math.hypot(e.velocityX, e.velocityY)
        if (fast < 80 || still) { runOnJS(rest)(); return }
        const longX = Math.abs(e.velocityX) >= Math.abs(e.velocityY), done = (ok?: boolean) => { "worklet"; if (ok) runOnJS(rest)() }
        runOnJS(moves)({ x: clampX(x.value - rollsOn(e.velocityX, SLOWS) / z), y: clampY(y.value - rollsOn(e.velocityY, SLOWS) / z), z })
        x.value = withDecay({ velocity: -e.velocityX / z, deceleration: SLOWS, clamp: [l.x0, l.x1] }, longX ? done : undefined)
        y.value = withDecay({ velocity: -e.velocityY / z, deceleration: SLOWS, clamp: [l.y0, l.y1] }, longX ? undefined : done)
      })
    const pinch = Gesture.Pinch()
      .onStart(() => { "worklet"; stop(); runOnJS(moves)() })
      .onChange((e) => {
        "worklet"
        const l = limits.value, r = size.value, z = Math.exp(lz.value), to = Math.max(l.z0, Math.min(l.z1, lz.value + Math.log(e.scaleChange))), z2 = Math.exp(to)
        const dx = e.focalX - r.w / 2, dy = e.focalY - r.h / 2
        x.value = clampX(x.value + dx / z - dx / z2)
        y.value = clampY(y.value + dy / z - dy / z2)
        lz.value = to
      })
      .onEnd(() => { "worklet"; runOnJS(apart)() })
    const touch = Gesture.Tap().maxDuration(260).maxDistance(10).onEnd((e, ok) => { "worklet"; if (ok) runOnJS(tap)(e.x, e.y) })
    const long = Gesture.LongPress().minDuration(300).maxDistance(12)
      .onStart((e) => { "worklet"; runOnJS(press)(e.x, e.y) })
      .onFinalize((_e, ok) => { "worklet"; if (ok) runOnJS(release)() })
    return Gesture.Simultaneous(pan, pinch, touch, long)
  }, [x, y, lz, limits, size, still, moves, rest, apart, finger, stop, tap, press, release])

  const el = useRef<any>(null)
  const ready = !!at
  useEffect(() => {
    if (!web || !ready) return
    const node = el.current as HTMLElement
    let timer: ReturnType<typeof setTimeout> | undefined, over: string | null = null
    const place = (e: { clientX: number; clientY: number }) => { const b = node.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] as const }
    const hover = (id: string | null) => { if (id !== over) { over = id; node.style.cursor = id ? "pointer" : "grab"; held(id) } }
    const offWheel = activeWheel(node, (e) => {
      e.preventDefault()
      const [px, py] = place(e), l = limits.value, r = size.value, z = Math.exp(lz.value)
      const to = Math.max(l.z0, Math.min(l.z1, lz.value + Math.log(wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey)))), z2 = Math.exp(to), dx = px - r.w / 2, dy = py - r.h / 2
      hover(null)
      if (timer === undefined) { stop(); moves() }
      x.value = Math.max(l.x0, Math.min(l.x1, x.value + dx / z - dx / z2))
      y.value = Math.max(l.y0, Math.min(l.y1, y.value + dy / z - dy / z2))
      lz.value = to
      clearTimeout(timer)
      timer = setTimeout(() => { timer = undefined; settle() }, QUIET)
    })
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return
      if (e.buttons) return hover(null)
      const [px, py] = place(e)
      hover(hit(px, py, 4)?.id ?? null)
    }
    const leave = (e: PointerEvent) => { if (e.pointerType === "mouse") hover(null) }
    const no = (e: Event) => e.preventDefault() // a finger held down: the map's own card, not the browser's menu
    node.addEventListener("pointermove", move)
    node.addEventListener("pointerleave", leave)
    node.addEventListener("contextmenu", no)
    return () => { offWheel(); clearTimeout(timer); node.removeEventListener("pointermove", move); node.removeEventListener("pointerleave", leave); node.removeEventListener("contextmenu", no) }
  }, [ready, hit, held, moves, settle, stop, x, y, lz, limits, size])

  // ---- what is drawn ----
  const lively = alive && !still
  const next = useMemo(() => {
    if (!made || !room) return null
    const s = drawnSize({ ...room, pad })
    return { cam: made.cam, rough: made.rough, drawn: drawMap(book, made.cam, s.w, s.h, look, { hold, spins: lively }) }
  }, [book, made, room, pad, look, hold, lively])
  // two places for a drawing: the one in front is seen, the newest waits in the other for two frames. Both are kept and only
  // changed: making one is most of the work
  const [, turned] = useReducer((n: number) => n + 1, 0)
  const two = useRef<{ of: [typeof next, typeof next]; front: 0 | 1 }>({ of: [null, null], front: 0 }).current
  const back = two.front ? 0 : 1
  if (next && !two.of.includes(next)) two.of[two.of[two.front] ? back : two.front] = next
  const ids = useRef(new WeakMap<object, number>()), count = useRef(0)
  const idOf = (o: object) => { let n = ids.current.get(o); if (!n) ids.current.set(o, (n = ++count.current)); return n }
  useEffect(() => {
    if (!next || two.of[two.front] === next) return
    let b = 0
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => { const old = two.front; two.front = old ? 0 : 1; turned() }) })
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b) }
  }, [next, two])
  // the second place is made ready while nothing happens, so that the first drag does not have to
  const [spare, setSpare] = useState(false)
  useEffect(() => { if (!at || spare) return; const t = setTimeout(() => setSpare(true), 700); return () => clearTimeout(t) }, [at, spare])
  const icons = useMemo(() => [...new Set(book.quests.map((q) => iconName(q.icon)))].sort().join(" "), [book])

  return (
    <View style={{ flex: 1, overflow: "hidden", backgroundColor: look.bg }} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (w > 0 && h > 0) setRoom((r) => (r && r.w === w && r.h === h ? r : { w, h })) }}>
      <GestureDetector gesture={gesture} touchAction="none">
        <View ref={el} collapsable={false} accessibilityLabel={`${t.quests.map}: ${book.name}`} {...({ dataSet: { questmap: book.id, cam: at ? `${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(4)}` : "", moving: moving ? "1" : "0", hot: hot?.id ?? "" } } as object)}
          style={[FILL, web && ({ touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", cursor: "grab", contain: "strict" } as object)]}>
          {web && <style>{PAUSE}</style>}
          {room && at && <>
            <Clouds book={book} look={look} c={shared} room={room} />
            <Stars look={look} c={shared} room={room} lively={lively && (web || !moving)} />
            <Animated.View pointerEvents="none" {...({ dataSet: { alive: hot?.id ?? "" } } as object)} style={[FILL, { opacity: hot ? 0.26 : 1, transitionProperty: "opacity", transitionDuration: still ? 0 : 140 } as object]}>
              {([0, 1] as const).map((i) => {
                const l = two.of[i], on = i === two.front
                if (!l) return spare && !on ? <Layer key={i} c={shared} cam={at} room={room} w={1} h={1} on={false}><Drawing d={NOTHING} look={look} icons={icons} /></Layer> : null
                return (
                  <Layer key={i} c={shared} cam={l.cam} room={room} w={l.drawn.w} h={l.drawn.h} on={on}>
                    <Drawing d={l.drawn} look={look} icons={icons} rough={l.rough} gone={!on && l !== next} />
                    {lively && on && <Alive key={idOf(l)} d={l.drawn} look={look} paused={!web && (moving || !!hot)} wait={moving} room={room} dx={(at.x - l.cam.x) * l.cam.z} dy={(at.y - l.cam.y) * l.cam.z} />}
                    <Areas book={book} cam={l.cam} w={l.drawn.w} h={l.drawn.h} look={look} />
                  </Layer>
                )
              })}
            </Animated.View>
            {next && hot && <Layer key={`hot-${idOf(next)}`} c={shared} cam={next.cam} room={room} w={next.drawn.w} h={next.drawn.h}><Needs book={book} q={hot} cam={next.cam} w={next.drawn.w} h={next.drawn.h} look={look} still={still} /></Layer>}
            {next && moment && lively && <Layer key={`moment-${idOf(next)}`} c={shared} cam={next.cam} room={room} w={next.drawn.w} h={next.drawn.h}><Burst key={`${moment.id}${moment.lit}`} book={book} m={moment} cam={next.cam} w={next.drawn.w} h={next.drawn.h} look={look} /></Layer>}
          </>}
        </View>
      </GestureDetector>
      {room && at && children?.(shared, room, at)}
    </View>
  )
})

/** a drawing made for the camera `cam`, held where the camera is now */
function Layer({ c, cam, room, w, h, on = true, children }: { c: Shared; cam: Cam; room: { w: number; h: number }; w: number; h: number; /** seen; else it waits */ on?: boolean; children: ReactNode }) {
  const st = useAnimatedStyle(() => { const z = Math.exp(c.lz.value); return { transform: [{ translateX: (cam.x - c.x.value) * z }, { translateY: (cam.y - c.y.value) * z }, { scale: z / cam.z }] } })
  return <Animated.View pointerEvents="none" aria-hidden={!on} style={[{ position: "absolute", left: (room.w - w) / 2, top: (room.h - h) / 2, width: w, height: h, opacity: on ? 1 : 0 }, LAYER, st]}>{children}</Animated.View>
}

const NOTHING: Drawn = { w: 1, h: 1, under: [], icons: [], over: [], glows: [], runs: [] }

/** the areas' names with how many of their quests are done */
const Areas = memo(function Areas({ book, cam, w, h, look }: { book: Book; cam: Cam; w: number; h: number; look: QuestLook }) {
  const f = Math.max(11.5, 9 + 8 * cam.z)
  return <>{book.areas.map((a) => {
    const x = (a.x * UNIT - cam.x) * cam.z + w / 2, y = (a.y * UNIT - cam.y) * cam.z + h / 2
    if (x < -200 || x > w + 200 || y < -40 || y > h + 40) return null
    return (
      <View key={a.id} {...({ dataSet: { area: a.id } } as object)} style={{ position: "absolute", left: x - 200, top: y - f * 0.98, width: 400, flexDirection: "row", justifyContent: "center", gap: f * 0.55 }}>
        <Text numberOfLines={1} style={inter(600, f, { color: alpha(look.ink, a.done ? 0.85 : 0.5), lineHeight: f * 1.3 })}>{a.name}</Text>
        <Text style={inter(500, f, { color: look.sub, lineHeight: f * 1.3, fontVariant: ["tabular-nums"] })}>{a.done}/{a.of}</Text>
      </View>
    )
  })}</>
})

// ---- what moves by itself ----
const forever = (ms: number, paused: boolean, how: string, delay = 0) => ({ animationDuration: ms, animationIterationCount: "infinite", animationTimingFunction: how, animationPlayState: paused ? "paused" : "running", animationDelay: delay }) as object
const MANY = 26
/** `dx`, `dy` = how far the map rests from where the drawing was made, in its px */
const Alive = memo(function Alive({ d, look, paused, wait, room, dx, dy }: { d: Drawn; look: QuestLook; paused: boolean; /** the map moves: no more lights for now */ wait: boolean; room: { w: number; h: number }; dx: number; dy: number }) {
  // the lights of a new drawing come a few at a time: all at once would hold up a touch
  const [lit, setLit] = useState(0), most = Math.min(MANY, Math.max(d.glows.length, d.runs.length))
  useEffect(() => { if (wait || lit >= most) return; const a = requestAnimationFrame(() => setLit(lit + 4)); return () => cancelAnimationFrame(a) }, [wait, lit, most])
  const seen = (x: number, y: number) => Math.abs(x - dx - d.w / 2) < room.w / 2 + 60 && Math.abs(y - dy - d.h / 2) < room.h / 2 + 60
  return <>
    {d.glows.map((g, i) => ({ g, i })).filter(({ g }) => seen(g.x, g.y)).slice(0, Math.min(lit, MANY)).map(({ g, i }) => <Glow key={g.key} x={g.x} y={g.y} r={g.r} color={look.area[g.color]} k={look.glowK} paused={paused} delay={-i * 470} />)}
    {d.glows.filter((g) => g.big).map((g) => <Spin key={g.key} x={g.x} y={g.y} r={g.r} color={look.area[g.color]} paused={paused} />)}
    {d.runs.map((r, i) => ({ r, i })).filter(({ r }) => seen(r.x1, r.y1) || seen(r.x2, r.y2)).slice(0, Math.min(lit, MANY)).map(({ r, i }) => <Spark key={r.key} x={r.x1} y={r.y1} dx={r.x2 - r.x1} dy={r.y2 - r.y1} color={r.color} paused={paused} delay={-i * 610} />)}
  </>
})
/** the spark that runs along a line to a ready quest */
const Spark = memo(function Spark({ x, y, dx, dy, color, paused, delay }: { x: number; y: number; dx: number; dy: number; color: string; paused: boolean; delay: number }) {
  return (
    <Animated.View style={[{ position: "absolute", left: x - 2.2, top: y - 2.2, width: 4.4, height: 4.4, borderRadius: 2.2, backgroundColor: color, opacity: 0 },
      { animationName: { from: { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] }, "50%": { opacity: 1, transform: [{ translateX: dx / 2 }, { translateY: dy / 2 }] }, to: { opacity: 0, transform: [{ translateX: dx }, { translateY: dy }] } }, ...forever(2200, paused, "linear", delay) } as object]} />
  )
})
/** the breath of a ready quest's light */
const Glow = memo(function Glow({ x, y, r, color, k, paused, delay }: { x: number; y: number; r: number; color: string; k: number; paused: boolean; delay: number }) {
  const id = useSvgId("qg"), R = r * 1.9
  return (
    <Animated.View style={[{ position: "absolute", left: x - R, top: y - R, width: 2 * R, height: 2 * R, zIndex: -1 }, { animationName: { from: { opacity: 0 }, "50%": { opacity: 1 }, to: { opacity: 0 } }, ...forever(2600, paused, "ease-in-out", delay) } as object]}>
      <Svg width={2 * R} height={2 * R}><Defs><RadialGradient id={id}><Stop offset="0" stopColor={color} stopOpacity={k} /><Stop offset="0.5" stopColor={color} stopOpacity={k} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs><Circle cx={R} cy={R} r={R} fill={`url(#${id})`} /></Svg>
    </Animated.View>
  )
})
/** the turning dashes around a big ready quest */
const Spin = memo(function Spin({ x, y, r, color, paused }: { x: number; y: number; r: number; color: string; paused: boolean }) {
  const R = r * 1.3, s = 2 * R + 4, w = ringWidth(r) * 0.8
  return (
    <Animated.View style={[{ position: "absolute", left: x - s / 2, top: y - s / 2, width: s, height: s }, { animationName: { from: { transform: [{ rotate: "0deg" }] }, to: { transform: [{ rotate: "360deg" }] } }, ...forever(16400, paused, "linear") } as object]}>
      <Svg width={s} height={s}><Circle cx={s / 2} cy={s / 2} r={R} fill="none" stroke={color} strokeOpacity={0.55} strokeWidth={w} strokeDasharray={outerDash(r, true)} /></Svg>
    </Animated.View>
  )
})

/** the soft colours of the areas: drawn once, small, and stretched (the web's canvas less: its grain would show) */
const SMALL = web ? 2 : 8
const Clouds = memo(function Clouds({ book, look, c, room }: { book: Book; look: QuestLook; c: Shared; room: { w: number; h: number } }) {
  const list = useMemo(() => clouds(book), [book])
  const b = useMemo(() => ({ x0: Math.min(...list.map((l) => l.x - l.rx)), y0: Math.min(...list.map((l) => l.y - l.ry)), x1: Math.max(...list.map((l) => l.x + l.rx)), y1: Math.max(...list.map((l) => l.y + l.ry)) }), [list])
  const k = UNIT / SMALL, w = (b.x1 - b.x0) * k, h = (b.y1 - b.y0) * k, cx = ((b.x0 + b.x1) / 2) * UNIT, cy = ((b.y0 + b.y1) / 2) * UNIT
  const st = useAnimatedStyle(() => { const z = Math.exp(c.lz.value); return { transform: [{ translateX: (cx - c.x.value) * z }, { translateY: (cy - c.y.value) * z }, { scale: z * SMALL }] } }, [cx, cy])
  if (!list.length) return null
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: (room.w - w) / 2, top: (room.h - h) / 2, width: w, height: h }, LAYER, st]}>
      <CloudPicture w={w} h={h} look={look} list={list.map((l) => ({ color: l.color, x: (l.x - b.x0) * k, y: (l.y - b.y0) * k, rx: l.rx * k, ry: l.ry * k }))} />
    </Animated.View>
  )
})

/** two sheets of stars that follow the map more slowly than it moves */
const Stars = memo(function Stars({ look, c, room, lively }: { look: QuestLook; c: Shared; room: { w: number; h: number }; lively: boolean }) {
  return <><Sheet look={look} c={c} room={room} lively={lively} n={95} seed={0} slow={0.14} ms={5200} /><Sheet look={look} c={c} room={room} lively={lively} n={95} seed={300} slow={0.24} ms={3700} /></>
})
function Sheet({ look, c, room, lively, n, seed, slow, ms }: { look: QuestLook; c: Shared; room: { w: number; h: number }; lively: boolean; n: number; seed: number; slow: number; ms: number }) {
  const { w, h } = room, d = useMemo(() => stars(Math.round(n * Math.min(1, (w * h) / 900_000 + 0.25)), w, h, seed), [n, w, h, seed])
  const st = useAnimatedStyle(() => { const a = (c.x.value * slow) % w, b = (c.y.value * slow) % h; return { transform: [{ translateX: -((a + w) % w) }, { translateY: -((b + h) % h) }] } }, [w, h, slow])
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width: 2 * w, height: 2 * h }, LAYER, st]}>
      <Animated.View style={{ animationName: { from: { opacity: 1 }, "50%": { opacity: 0.55 }, to: { opacity: 1 } }, ...forever(ms, !lively, "ease-in-out") } as object}>
        <Svg width={2 * w} height={2 * h}>{d.map((s, i) => <Path key={i} d={s.d} fill={look.star} fillOpacity={s.o * look.starK} />)}</Svg>
      </Animated.View>
    </Animated.View>
  )
}

// ---- pointed at ----
/** one quest drawn by itself on the map, at x, y */
function Node({ q, x, y, z, state, k = 1, look, pre }: { q: Quest; x: number; y: number; z: number; state: State; k?: number; look: QuestLook; pre: string }) {
  const r = q.r * z * k, f = useMemo(() => faceOf(q, state, r, look, { x, y, tick: true }), [q, state, r, look, x, y])
  return <><Strokes list={f.under} /><G transform={`translate(${x} ${y}) scale(${r * ICON_K})`}><IconShapes icon={iconName(q.icon)} pre={pre + (state ? "" : "g")} grey={state ? undefined : later(look)} /></G><Strokes list={f.over} /></>
}
/** the lines to everything this quest needs, wherever it is: whole = done, dots = not yet; and their names */
function Needs({ book, q, cam, w, h, look, still }: { book: Book; q: Quest; cam: Cam; w: number; h: number; look: QuestLook; still: boolean }) {
  const pre = useSvgId("qn"), { z } = cam
  const at = (a: { x: number; y: number }): [number, number] => [(a.x * UNIT - cam.x) * z + w / 2, (a.y * UNIT - cam.y) * z + h / 2]
  const needs = q.needs.map((k) => book.by.get(k)!), names = gradientsOf([q, ...needs].map((a) => iconName(a.icon)))
  const [qx, qy] = at(q)
  // only as big as what it shows: the names stand within 160 px of their quests
  const all = [q, ...needs].map(at), x0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p[0])) - 160)), y0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p[1])) - 160))
  const sw = Math.max(1, Math.min(w, Math.ceil(Math.max(...all.map((p) => p[0])) + 160)) - x0), sh = Math.max(1, Math.min(h, Math.ceil(Math.max(...all.map((p) => p[1])) + 160)) - y0)
  return (
    <Animated.View style={{ animationName: { from: { opacity: 0 }, to: { opacity: 1 } }, animationDuration: still ? 0 : 140 } as object}>
      <Svg width={sw} height={sh} viewBox={`${x0} ${y0} ${sw} ${sh}`} style={{ position: "absolute", left: x0, top: y0 }}>
        <Defs><Gradients pre={pre} names={names} /><Gradients pre={`${pre}g`} names={names} grey={later(look)} /></Defs>
        {needs.map((a) => {
          const v = between(a, q, at, z), d = `M${v[2]} ${v[3]}L${v[0]} ${v[1]}`, c = a.state ? look.area[a.color] : look.ink
          return <G key={a.id}><Path d={d} stroke={c} strokeWidth={9} strokeOpacity={0.14} strokeLinecap="round" /><Path d={d} stroke={c} strokeWidth={2.2} strokeLinecap="round" strokeDasharray={a.state === 2 ? undefined : "1 7"} /></G>
        })}
        {needs.map((a) => { const [x, y] = at(a); return <Node key={a.id} q={a} x={x} y={y} z={z} state={a.state} look={look} pre={pre} /> })}
        <Node q={q} x={qx} y={qy} z={z} k={1.1} state={q.state} look={look} pre={pre} />
        {nameSpots([q, ...needs].map((a) => { const [x, y] = at(a); return { id: a.id, name: a.name, x, y, r: a.reach * z } })).map((a) => a.lines.map((l, i) => [look.bg, null].map((s) => (
          <SvgText key={`${a.id}${i}${s}`} x={a.x} y={a.y + i * 15} textAnchor="middle" fontSize={12.5} fontWeight="500" fontFamily={web ? "Inter, 'Noto Sans SC', system-ui, sans-serif" : undefined} fill={s ?? look.ink} stroke={s ?? undefined} strokeWidth={s ? 5 : 0} strokeLinejoin="round">{l}</SvgText>
        ))))}
      </Svg>
    </Animated.View>
  )
}

// ---- a quest is completed ----
const once = (ms: number, delay = 0, how = "ease-out") => ({ animationDuration: ms, animationDelay: delay, animationTimingFunction: how, animationFillMode: "both" }) as object
function Burst({ book, m, cam, w, h, look }: { book: Book; m: Moment; cam: Cam; w: number; h: number; look: QuestLook }) {
  const pre = useSvgId("qb"), { z } = cam
  const at = (a: { x: number; y: number }): [number, number] => [(a.x * UNIT - cam.x) * z + w / 2, (a.y * UNIT - cam.y) * z + h / 2]
  const q = book.by.get(m.id)
  if (!q) return null
  const c = look.area[q.color], next = m.next.map((k) => book.by.get(k)).filter((a): a is Quest => !!a)
  const ring = (key: string, x: number, y: number, from: number, to: number, color: string, width: number, ms: number, delay: number) => (
    <Animated.View key={key} style={[{ position: "absolute", left: x - to, top: y - to, width: 2 * to, height: 2 * to, borderRadius: to, borderWidth: width, borderColor: color }, { animationName: { from: { opacity: 1, transform: [{ scale: from / to }] }, to: { opacity: 0, transform: [{ scale: 1 }] } }, ...once(ms, delay) } as object]} />
  )
  const pop = (a: Quest, keys: object, ms: number, how: string) => {
    const [x, y] = at(a), s = a.reach * z * 1.5 + 8, names = gradientsOf([iconName(a.icon)])
    return (
      <Animated.View key={`pop${a.id}`} style={[{ position: "absolute", left: x - s, top: y - s, width: 2 * s, height: 2 * s }, { animationName: keys, ...once(ms, 0, how) } as object]}>
        <Svg width={2 * s} height={2 * s}><Defs><Gradients pre={pre + a.id} names={names} /></Defs><Node q={a} x={s} y={s} z={z} state={a.state} look={look} pre={pre + a.id} /></Svg>
      </Animated.View>
    )
  }
  if (m.lit) return <>{next.map((a) => { const [x, y] = at(a), r = a.r * z * 1.3; return [ring(a.id, x, y, r, r + 26, look.area[a.color], 2, 700, 0), pop(a, { from: { transform: [{ scale: 0.86 }] }, "60%": { transform: [{ scale: 1.06 }] }, to: { transform: [{ scale: 1 }] } }, 450, "ease-out")] })}</>
  const [x, y] = at(q), r = q.r * z
  return <>
    {[0, 1, 2].map((i) => ring(`r${i}`, x, y, r, r + 90, c, 2, 1000 - i * 180, 100 + i * 180))}
    {Array.from({ length: 24 }, (_, i) => {
      const a = i * 15, from = r * 1.4, to = from + 36 + (i % 3) * 16
      return <Animated.View key={i} style={[{ position: "absolute", left: x - 4.5, top: y - 0.9, width: 9, height: 1.8, borderRadius: 0.9, backgroundColor: i % 2 ? c : look.ink },
        { animationName: { from: { opacity: 1, transform: [{ rotate: `${a}deg` }, { translateX: from + 4 }, { scaleX: 1 }] }, to: { opacity: 0, transform: [{ rotate: `${a}deg` }, { translateX: to }, { scaleX: 0.1 }] } }, ...once(1000, 100) } as object]} />
    })}
    {next.filter((a) => !a.hidden).map((a) => {
      const v = between(q, a, at, z), L = Math.hypot(v[2] - v[0], v[3] - v[1]), turn = (Math.atan2(v[3] - v[1], v[2] - v[0]) * 180) / Math.PI, t = lineWidth(z) * 1.6
      return (
        <View key={a.id} style={{ position: "absolute", left: v[0], top: v[1] - t / 2, width: L, height: t, transformOrigin: "left center", transform: [{ rotate: `${turn}deg` }] }}>
          <Animated.View style={[{ width: L, height: t, backgroundColor: look.area[a.color], transformOrigin: "left center" }, { animationName: { from: { transform: [{ scaleX: 0 }] }, to: { transform: [{ scaleX: 1 }] } }, ...once(800, 350, "ease-in-out") } as object]} />
        </View>
      )
    })}
    {pop(q, { from: { transform: [{ scale: 1 }] }, "50%": { transform: [{ scale: 1.16 }] }, to: { transform: [{ scale: 1 }] } }, 500, "ease-in-out")}
  </>
}

/** the overview at the lower left of wide screens, with the window as a frame in it. A press goes there */
export const MiniMap = memo(function MiniMap({ book, look, c, room, go }: { book: Book; look: QuestLook; c: Shared; room: { w: number; h: number }; go: (x: number, y: number) => void }) {
  const g = useMemo(() => {
    const b = boxOf(book.quests), x0 = b.x0 - 0.5, y0 = b.y0 - 0.5, W = b.x1 - b.x0 + 1, H = b.y1 - b.y0 + 1, k = Math.min(150 / W, 116 / H)
    const d: Record<State, string> = { 0: "", 1: "", 2: "" }
    for (const q of book.quests) { const r = q.big ? 2.2 : 1.3; d[q.state] += `M${(10 + (q.x - x0) * k - r).toFixed(1)} ${(10 + (q.y - y0) * k).toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z` }
    return { x0, y0, k, w: W * k + 20, h: H * k + 20, d }
  }, [book])
  const st = useAnimatedStyle(() => {
    const z = Math.exp(c.lz.value), s = g.k / UNIT, l = 10 + (c.x.value - room.w / 2 / z) * s - g.x0 * g.k, t = 10 + (c.y.value - room.h / 2 / z) * s - g.y0 * g.k
    const x = Math.max(4, l), y = Math.max(4, t)
    return { left: x, top: y, width: Math.max(8, Math.min(g.w - 4, l + (room.w / z) * s) - x), height: Math.max(8, Math.min(g.h - 4, t + (room.h / z) * s) - y) }
  }, [g, room])
  return (
    <View {...({ dataSet: { minimap: "1" } } as object)} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
      onResponderRelease={(e) => { const { locationX: x, locationY: y } = e.nativeEvent; go((g.x0 + (x - 10) / g.k) * UNIT, (g.y0 + (y - 10) / g.k) * UNIT) }}
      style={{ width: g.w, height: g.h, borderRadius: 20, backgroundColor: look.card, boxShadow: `0px 0px 0px 1px ${look.hair}, ${look.shadow}`, overflow: "hidden" }}>
      <View pointerEvents="none" style={FILL}>
        <Svg width={g.w} height={g.h}><Path d={g.d[0]} fill={look.line} /><Path d={g.d[1]} fill={look.ready} /><Path d={g.d[2]} fill={look.doneDot} /></Svg>
        <Animated.View style={[{ position: "absolute", borderRadius: 5, borderWidth: 1.2, borderColor: look.ink }, st]} />
      </View>
    </View>
  )
})
