/** The picture viewer's zoom (ui/FileViewer), from fitted up to 5x. The maths is in lib/zoom.
 *  - a wheel (or a trackpad pinch) zooms around the cursor; a click toggles fitted ↔ 2x there (a double-click too);
 *    a drag moves the zoomed picture; + − 0 on the keyboard; the − "Fit / 150%" + buttons in the viewer's bar.
 *  - fingers: a pinch zooms around them, a double tap toggles fitted ↔ 2.5x, one finger moves the zoomed picture.
 *  - fitted, a swipe goes to the next picture (or a pull down closes) as before; zoomed, it only moves the picture.
 *  The picture never leaves the room: it moves only until its edge meets the room's edge. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { Platform, Pressable, Text, View, type GestureResponderEvent, type StyleProp, type ViewInstance, type ViewStyle } from "react-native"
import { activeWheel } from "../lib/passiveWheel"
import { clampZoom, FIT, fitted, percent, pinchOf, step, wheelFactor, zoomAt, zoomed, type Zoom } from "../lib/zoom"
import { Icon } from "./Icon"
import { inter, NO_RING } from "./theme"

const web = Platform.OS === "web"

/** one zoom: what it is now, who watches it, the room and the picture's fitted size (for keeping it in sight) */
export type Zoomer = {
  get: () => Zoom
  /** soft: glide there (a click, a button), not under the fingers */
  set: (z: Zoom, soft?: boolean) => void
  soft: () => boolean
  sub: (f: () => void) => () => void
  fit: () => void
  /** to size k around a spot (from the room's middle), or the room's middle */
  to: (k: number, px?: number, py?: number) => void
  room: { w: number; h: number }
  pic: { w?: number; h?: number }
}

export function useZoomer(): Zoomer {
  const r = useRef<Zoomer | null>(null)
  if (!r.current) {
    let z = FIT, glide = false
    const ws = new Set<() => void>()
    const me: Zoomer = {
      get: () => z,
      soft: () => glide,
      sub: (f) => { ws.add(f); return () => { ws.delete(f) } },
      set: (n, soft = false) => {
        const c = clampZoom(n, me.room.w, me.room.h, fitted(me.room.w, me.room.h, me.pic.w, me.pic.h))
        glide = soft
        if (c.k === z.k && c.x === z.x && c.y === z.y) return
        z = c
        ws.forEach((f) => f())
      },
      fit: () => me.set(FIT, true),
      to: (k, px = 0, py = 0) => me.set(zoomAt(z, k, px, py), true),
      room: { w: 0, h: 0 },
      pic: {},
    }
    r.current = me
  }
  return r.current
}

export const useZoom = (zm: Zoomer) => useSyncExternalStore(zm.sub, zm.get, zm.get)

type Pt = { x: number; y: number }
type Grab = { n: number; base: Zoom; pts: Pt[]; first: Pt; moved: boolean; multi: boolean; was: boolean; mouse: boolean }

/** the stage: the room the picture is fitted in (roomStyle), the picture zoomed inside it, and `over` (the side arrows)
 *  on top. onSwipe: a swipe while fitted (the next picture, the one before, or a pull down) */
export function ZoomStage({ zm, roomStyle, onSwipe, onRoom, children, over, dataSet }: {
  zm: Zoomer; roomStyle?: StyleProp<ViewStyle>; onSwipe: (dx: number, dy: number) => void; onRoom?: (w: number, h: number) => void
  children: ReactNode; over?: ReactNode; dataSet?: object
}) {
  const z = useZoom(zm)
  const room = useRef<ViewInstance>(null)
  const at = useRef<Pt>({ x: 0, y: 0 }) // the room's top left on the screen
  const g = useRef<Grab | null>(null)
  const tap = useRef<{ t: number; x: number; y: number } | null>(null)
  const [, redraw] = useState(0)
  // where the room is, so a spot on the screen can be told from its middle
  const place = () => {
    const el = room.current as unknown as { getBoundingClientRect?: () => DOMRect } | null
    if (web && el?.getBoundingClientRect) {
      const b = el.getBoundingClientRect()
      at.current = { x: b.left + window.scrollX, y: b.top + window.scrollY }
    } else room.current?.measureInWindow((x: number, y: number) => { at.current = { x, y } })
  }
  const rel = (p: { pageX: number; pageY: number }): Pt => ({ x: p.pageX - at.current.x - zm.room.w / 2, y: p.pageY - at.current.y - zm.room.h / 2 })
  const points = (e: GestureResponderEvent): Pt[] => {
    const t = e.nativeEvent.touches
    return t && t.length ? Array.from(t).map(rel) : [rel(e.nativeEvent)]
  }
  const begin = (e: GestureResponderEvent, keep?: Grab) => {
    const pts = points(e)
    const mouse = web && String((e.nativeEvent as { type?: string }).type ?? "").startsWith("mouse")
    g.current = { n: pts.length, base: zm.get(), pts, first: keep?.first ?? rel(e.nativeEvent), moved: keep?.moved ?? false, multi: (keep?.multi ?? false) || pts.length > 1, was: keep?.was ?? zoomed(zm.get()), mouse: keep?.mouse ?? mouse }
  }
  const move = (e: GestureResponderEvent) => {
    let s = g.current
    if (!s) return
    const pts = points(e)
    // a finger more or one fewer: carry on from here
    if (pts.length !== s.n) { begin(e, { ...s, moved: true }); return }
    s = g.current!
    if (pts.length >= 2) {
      const a = pinchOf(s.pts[0], s.pts[1]), b = pinchOf(pts[0], pts[1])
      if (a.d < 4) return
      const k = zoomAt(s.base, s.base.k * (b.d / a.d), a.x, a.y)
      zm.set({ k: k.k, x: k.x + b.x - a.x, y: k.y + b.y - a.y })
      s.moved = true
      return
    }
    const dx = pts[0].x - s.pts[0].x, dy = pts[0].y - s.pts[0].y
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) s.moved = true
    if (zoomed(s.base)) zm.set({ ...s.base, x: s.base.x + dx, y: s.base.y + dy })
  }
  const end = (e: GestureResponderEvent) => {
    const s = g.current
    g.current = null
    if (!s) return
    const p = rel(e.nativeEvent)
    if (s.multi) return
    if (s.moved) {
      if (!s.was && !zoomed(zm.get())) onSwipe(p.x - s.first.x, p.y - s.first.y)
      return
    }
    // a click toggles (the second click of a double-click is the same toggle); a tap only when it is the second one
    const now = Date.now(), last = tap.current
    const near = !!last && now - last.t < 350 && Math.abs(last.x - p.x) < 30 && Math.abs(last.y - p.y) < 30
    if (s.mouse) {
      tap.current = near ? null : { t: now, ...p }
      if (!near) toggle(p, 2)
    } else if (near) { tap.current = null; toggle(p, 2.5) }
    else tap.current = { t: now, ...p }
  }
  const toggle = (p: Pt, k: number) => (zoomed(zm.get()) ? zm.fit() : zm.to(k, p.x, p.y))
  // web: the wheel and a trackpad pinch zoom around the cursor; + − 0 on the keyboard
  useEffect(() => {
    if (!web) return
    const el = room.current as unknown as HTMLElement | null
    const off = el?.parentElement ? activeWheel(el.parentElement, (e) => {
      e.preventDefault()
      place()
      const p = rel(e)
      const c = zm.get()
      zm.set(zoomAt(c, c.k * wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey), p.x, p.y))
    }) : undefined
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const k = zm.get().k
      if (e.key === "+" || e.key === "=") zm.to(step(k, 1))
      else if (e.key === "-" || e.key === "_") zm.to(step(k, -1))
      else if (e.key === "0") zm.fit()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    // a double-click would select words, and a drag after it would drag them (which ends the pan)
    const still = (e: Event) => e.preventDefault()
    const stage = el?.parentElement
    stage?.addEventListener("dragstart", still)
    stage?.addEventListener("selectstart", still)
    window.addEventListener("keydown", key, true)
    return () => { off?.(); window.removeEventListener("keydown", key, true); stage?.removeEventListener("dragstart", still); stage?.removeEventListener("selectstart", still) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const big = zoomed(z)
  const glide = web && zm.soft() && !g.current
  return (
    <View style={[{ flex: 1, overflow: "hidden" }, web && ({ touchAction: "none", userSelect: "none", WebkitUserSelect: "none", cursor: big ? "grab" : "zoom-in" } as object)]} {...(dataSet ? { dataSet } : null)}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => { place(); begin(e) }} onResponderStart={(e) => { if (g.current) move(e) }} onResponderMove={move}
      onResponderEnd={(e) => { if (g.current && (e.nativeEvent.touches?.length ?? 0) > 0) move(e) }}
      onResponderRelease={end} onResponderTerminate={() => { g.current = null; redraw((x) => x + 1) }}>
      <View ref={room} pointerEvents="none" style={[{ flex: 1 }, roomStyle]}
        onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; zm.room = { w, h }; place(); zm.set(zm.get()); onRoom?.(w, h) }}>
        <View {...({ dataSet: { zoom: z.k.toFixed(2), zoomX: Math.round(z.x), zoomY: Math.round(z.y) } } as object)}
          style={[{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, transform: [{ translateX: z.x }, { translateY: z.y }, { scale: z.k }] },
            web && ({ transition: glide ? "transform .22s cubic-bezier(.2,.7,.2,1)" : "none", willChange: big ? "transform" : "auto" } as object)]}>
          {children}
        </View>
      </View>
      {over}
    </View>
  )
}

/** the bar's zoom: − "Fit"/"150%" +. Compact (phones): only the size, while zoomed; a tap fits it again */
export function ZoomBar({ zm, compact, labels }: { zm: Zoomer; compact?: boolean; labels: { zoomIn: string; zoomOut: string; fit: string; toFit: string } }) {
  const { k } = useZoom(zm)
  const big = k > 1.01
  const btn = (by: 1 | -1) => {
    const off = by > 0 ? k >= 4.99 : !big
    return (
      <Pressable onPress={() => zm.to(step(k, by))} disabled={off} accessibilityRole="button" accessibilityLabel={by > 0 ? labels.zoomIn : labels.zoomOut} aria-disabled={off} hitSlop={4}
        {...({ dataSet: { zoomStep: by > 0 ? "in" : "out" } } as object)}
        style={({ pressed }) => [{ width: 36, height: 44, alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name={by > 0 ? "plus" : "minus"} size={18} sw={1.8} color="#FFFFFF" />
      </Pressable>
    )
  }
  const level = (
    <Pressable onPress={() => zm.fit()} disabled={!big} accessibilityRole="button" accessibilityLabel={labels.toFit} {...({ dataSet: { zoomLevel: big ? percent(k) : "fit" } } as object)}
      style={({ pressed }) => [{ minWidth: 52, height: 28, paddingHorizontal: 8, borderRadius: 14, backgroundColor: big ? "rgba(255,255,255,0.10)" : "transparent", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={inter(500, 12.5, { color: big ? "#FFFFFF" : "rgba(255,255,255,0.6)", fontVariant: ["tabular-nums"] })}>{big ? percent(k) : labels.fit}</Text>
    </Pressable>
  )
  if (compact) return big ? level : null
  return <View style={{ flexDirection: "row", alignItems: "center" }}>{btn(-1)}{level}{btn(1)}</View>
}
