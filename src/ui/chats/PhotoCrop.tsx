/** which part of a photo a chat's round picture shows (EV0-146): the photo under a clear circle, the rest of it dimmed.
 *  A drag moves it, a pinch zooms; on the web also the wheel, the arrow keys and + −; wide screens have a slider. The
 *  circle is always full (the maths: lib/crop). Touches as in ui/Zoom: plain responders, which work inside a Modal
 *  everywhere. Nothing glides, so there is nothing to still for reduced motion. Shown by ChatEdit in its form's place */
import { useEffect, useReducer, useRef, useState, type RefObject } from "react"
import { Image, Platform, Pressable, StyleSheet, useWindowDimensions, View, type GestureResponderEvent, type ViewInstance } from "react-native"
import Svg, { Circle, Path } from "react-native-svg"
import { clampCrop, cropMost, slideOf, slideTo, zoomCrop } from "../../lib/crop"
import type { Shot } from "../../lib/fileIO"
import { useT } from "../../lib/lang"
import { activeWheel } from "../../lib/passiveWheel"
import { percent, pinchOf, wheelFactor, type Zoom } from "../../lib/zoom"
import { Icon } from "../Icon"
import { useTheme } from "../ThemeProvider"
import { NO_RING } from "../theme"

const web = Platform.OS === "web"
const hook = (k: string, v: string | number = "1") => ({ dataSet: { [k]: v } }) as object
/** the − and + buttons and keys; an arrow key (in circle widths) */
const STEP = 1.25, NUDGE = 0.04

type Pt = { x: number; y: number }

/** `at` holds the place chosen: read at the start, kept up to date */
export function PhotoCrop({ shot, at, page }: { shot: Shot; at: RefObject<Zoom>; /** fills a phone's page */ page?: boolean }) {
  const { t } = useT()
  const th = useTheme()
  const H = useWindowDimensions().height
  const [, draw] = useReducer((n: number) => n + 1, 0)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const stage = useRef<ViewInstance>(null)
  const mid = useRef<Pt>({ x: 0, y: 0 }) // the circle's middle on the screen
  const grab = useRef<{ base: Zoom; pts: Pt[] } | null>(null)
  const d = Math.max(1, Math.min(box.w, box.h) - 2 * (page ? 20 : 16))
  const most = cropMost(shot), z = at.current
  const set = (n: Zoom) => { at.current = clampCrop(n, shot); draw() }
  const zoomTo = (k: number, p?: Pt) => set(zoomCrop(at.current, k, shot, p?.x, p?.y))

  const place = () => {
    const el = stage.current as unknown as { getBoundingClientRect?: () => DOMRect } | null
    if (web && el?.getBoundingClientRect) {
      const b = el.getBoundingClientRect()
      mid.current = { x: b.left + window.scrollX + b.width / 2, y: b.top + window.scrollY + b.height / 2 }
    } else stage.current?.measureInWindow((x: number, y: number, w: number, h: number) => { mid.current = { x: x + w / 2, y: y + h / 2 } })
  }
  // a spot on the screen, from the circle's middle, in circle widths
  const rel = (p: { pageX: number; pageY: number }): Pt => ({ x: (p.pageX - mid.current.x) / d, y: (p.pageY - mid.current.y) / d })
  const points = (e: GestureResponderEvent) => { const ts = e.nativeEvent.touches; return ts?.length ? Array.from(ts).slice(0, 2).map(rel) : [rel(e.nativeEvent)] }
  const move = (e: GestureResponderEvent) => {
    const g = grab.current, pts = points(e)
    // the first touch, a finger more or one fewer: carry on from here
    if (!g || g.pts.length !== pts.length) { grab.current = { base: at.current, pts }; return }
    if (pts.length < 2) return set({ ...g.base, x: g.base.x + pts[0].x - g.pts[0].x, y: g.base.y + pts[0].y - g.pts[0].y })
    const a = pinchOf(g.pts[0], g.pts[1]), b = pinchOf(pts[0], pts[1])
    if (a.d * d < 4) return
    const n = zoomCrop(g.base, g.base.k * (b.d / a.d), shot, a.x, a.y)
    set({ ...n, x: n.x + b.x - a.x, y: n.y + b.y - a.y })
  }

  // web: the wheel (or a trackpad pinch) around the cursor, the keys
  const on = useRef({ wheel: (_: WheelEvent) => {}, key: (_: KeyboardEvent) => {} })
  on.current = {
    wheel: (e) => { e.preventDefault(); place(); zoomTo(at.current.k * wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey), rel(e)) },
    key: (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const c = at.current, slider = (document.activeElement as HTMLElement | null)?.getAttribute("role") === "slider"
      const ax = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, ay = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
      const by = /^[+=]$/.test(e.key) ? 1 : /^[-_]$/.test(e.key) ? -1 : slider ? ax - ay : 0
      if (by) zoomTo(c.k * STEP ** by)
      else if (ax || ay) { const far = NUDGE * (e.shiftKey ? 5 : 1); set({ ...c, x: c.x + ax * far, y: c.y + ay * far }) }
      else return
      e.preventDefault()
      e.stopPropagation()
    },
  }
  useEffect(() => {
    if (!web) return
    const off = activeWheel(stage.current as unknown as HTMLElement, (e) => on.current.wheel(e))
    const key = (e: KeyboardEvent) => on.current.key(e)
    window.addEventListener("keydown", key, true)
    return () => { off(); window.removeEventListener("keydown", key, true) }
  }, [])

  const s = d / Math.min(shot.w, shot.h), w = shot.w * s, h = shot.h * s
  const cx = box.w / 2, cy = box.h / 2, r = d / 2
  const button = (by: 1 | -1) => {
    const off = by > 0 ? z.k >= most - 0.001 : z.k <= 1.001
    return (
      <Pressable onPress={() => zoomTo(at.current.k * STEP ** by)} disabled={off} accessibilityRole="button" accessibilityLabel={by > 0 ? t.files.zoomIn : t.files.zoomOut} aria-disabled={off} {...hook("cropstep", by > 0 ? "in" : "out")}
        style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name={by > 0 ? "plus" : "minus"} size={18} sw={1.8} color={th.ink} />
      </Pressable>
    )
  }
  return (
    <>
      <View ref={stage} {...({ dataSet: { crop: z.k.toFixed(3), cropX: z.x.toFixed(3), cropY: z.y.toFixed(3), cropD: Math.round(d) } } as object)}
        accessible accessibilityRole={web ? "image" : "adjustable"} accessibilityLabel={t.chats.moveZoom} accessibilityValue={web ? undefined : { text: percent(z.k) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={(e) => zoomTo(at.current.k * (e.nativeEvent.actionName === "increment" ? STEP : 1 / STEP))}
        onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox({ w: width, h: height }); place() }}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => { place(); grab.current = null; move(e) }} onResponderStart={move} onResponderMove={move}
        onResponderEnd={(e) => { if (e.nativeEvent.touches?.length) move(e) }} onResponderRelease={() => { grab.current = null }} onResponderTerminate={() => { grab.current = null }}
        style={[{ overflow: "hidden", backgroundColor: "#0E1013" }, page ? { flex: 1 } : { height: Math.max(200, Math.min(372, H * 0.8 - 170)), marginTop: 18, borderRadius: 18 }, web && ({ touchAction: "none", userSelect: "none", WebkitUserSelect: "none", cursor: "grab" } as object)]}>
        {box.w > 0 && (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image source={{ uri: shot.uri }} resizeMode="stretch" resizeMethod="scale" fadeDuration={0} style={{ position: "absolute", left: cx - w / 2, top: cy - h / 2, width: w, height: h, transform: [{ translateX: z.x * d }, { translateY: z.y * d }, { scale: z.k }] }} />
            <Svg width={box.w} height={box.h} style={StyleSheet.absoluteFill}>
              <Path fillRule="evenodd" fill="rgba(14,16,19,0.62)" d={`M0 0H${box.w}V${box.h}H0ZM${cx - r} ${cy}a${r} ${r} 0 1 0 ${d} 0a${r} ${r} 0 1 0 ${-d} 0Z`} />
              <Circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={1} />
            </Svg>
          </View>
        )}
      </View>
      {!page && <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>{button(-1)}<Slider k={z.k} most={most} onK={(k) => zoomTo(k)} label={t.chats.zoom} />{button(1)}</View>}
    </>
  )
}

const KNOB = 22
function Slider({ k, most, onK, label }: { k: number; most: number; onK: (k: number) => void; label: string }) {
  const th = useTheme()
  const [w, setW] = useState(0)
  const from = useRef(0) // the track's start on the screen
  const s = slideOf(k, most), room = Math.max(1, w - KNOB)
  const go = (x: number) => onK(slideTo((x - from.current - KNOB / 2) / room, most))
  return (
    <View {...hook("cropslider")} accessible accessibilityRole={web ? undefined : "adjustable"} accessibilityLabel={label} accessibilityValue={web ? undefined : { text: percent(k) }}
      {...(web ? ({ role: "slider", tabIndex: 0, "aria-valuemin": 100, "aria-valuemax": Math.round(most * 100), "aria-valuenow": Math.round(k * 100), "aria-valuetext": percent(k) } as object) : null)}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]} onAccessibilityAction={(e) => onK(k * (e.nativeEvent.actionName === "increment" ? STEP : 1 / STEP))}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => most > 1} onMoveShouldSetResponder={() => most > 1} onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => { from.current = e.nativeEvent.pageX - e.nativeEvent.locationX; go(e.nativeEvent.pageX) }} onResponderMove={(e) => go(e.nativeEvent.pageX)}
      style={[{ flex: 1, height: 44, justifyContent: "center", opacity: most > 1 ? 1 : 0.4 }, web && ({ touchAction: "none", cursor: "pointer" } as object)]}>
      <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: th.ring }}><View style={{ width: KNOB / 2 + s * room, height: 4, borderRadius: 2, backgroundColor: th.ink }} /></View>
      <View pointerEvents="none" {...hook("cropknob")} style={{ position: "absolute", left: s * room, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: th.inverse.bg }} />
    </View>
  )
}
