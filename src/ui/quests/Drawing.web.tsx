/** The map's two big pictures on the web (EV0-154): the same as Drawing.tsx, painted on canvases. As one SVG, each new picture
 *  was 600 elements (and a copy of its icon for every quest) that the browser had to make, style, lay out and throw away
 *  again; and a browser may paint an SVG anew for every frame of a pinch. A canvas is a finished picture: it is only moved. */
import { memo, useLayoutEffect, useRef } from "react"
import { alpha } from "../../lib/themes"
import type { Cloud, Drawn, Stroke } from "../../lib/questDraw"
import { greyed, iconName, later, type Grey } from "./Art"
import { GRADIENTS, ICONS, type QuestIcon, type Shape } from "./drawings"
import type { QuestLook } from "./look"

type Ctx = CanvasRenderingContext2D
type Box = { x: number; y: number; w: number; h: number }
const paths = new Map<string, Path2D>(), boxes = new Map<string, Box>()
const pathOf = (d: string) => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p }
/** the boxes of the icons' shapes, which their gradients are measured by: asked of the browser once */
function measure() {
  if (boxes.size) return
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  svg.setAttribute("style", "position:absolute;width:0;height:0;visibility:hidden")
  const all = [...new Set((Object.values(ICONS) as Shape[][]).flat().map((s) => s.d))].map((d) => { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); svg.appendChild(p); return [d, p] as const })
  document.body.appendChild(svg)
  for (const [d, p] of all) { const b = p.getBBox(); boxes.set(d, { x: b.x, y: b.y, w: b.width, h: b.height }) }
  svg.remove()
}
const stopsOn = (g: CanvasGradient, stops: [number, string][], grey?: Grey) => { for (const [o, c] of stops) g.addColorStop(o, grey ? greyed(c, grey.on, grey.k) : c); return g }

/** one icon, in its box of 100 */
function icon(x: Ctx, name: QuestIcon, grey?: Grey) {
  for (const s of ICONS[name] as Shape[]) {
    const b = boxes.get(s.d)!, flat = !b.w || !b.h // an SVG gradient shows nothing on a shape without a height or a width
    x.save()
    if (s.t) x.rotate((parseFloat(s.t.slice(7)) * Math.PI) / 180) // "rotate(…)" is all there is
    const line = (n: string) => { const g = GRADIENTS[n]; return stopsOn(g.flat ? x.createLinearGradient(b.x, 0, b.x + b.w, 0) : x.createLinearGradient(0, b.y, 0, b.y + b.h), g.stops, grey) }
    if (s.f && !(s.f[0] === "@" && flat)) {
      const n = s.f[0] === "@" ? s.f.slice(1) : ""
      x.globalAlpha = s.fo != null ? s.fo * (grey?.k ?? 1) : 1
      if (n && GRADIENTS[n].r) { // round in the shape's own box: an ellipse where that is not a square
        x.save(); x.clip(pathOf(s.d)); x.transform(b.w, 0, 0, b.h, b.x, b.y)
        x.fillStyle = stopsOn(x.createRadialGradient(0.38, 0.28, 0, 0.38, 0.28, 0.85), GRADIENTS[n].stops, grey)
        x.fillRect(0, 0, 1, 1); x.restore()
      } else { x.fillStyle = n ? line(n) : grey ? greyed(s.f, grey.on, grey.k) : s.f; x.fill(pathOf(s.d)) }
    }
    if (s.s && !(s.s[0] === "@" && flat)) {
      x.globalAlpha = s.so != null ? s.so * (grey?.k ?? 1) : 1
      x.strokeStyle = s.s[0] === "@" ? line(s.s.slice(1)) : grey ? greyed(s.s, grey.on, grey.k) : s.s
      x.lineWidth = s.w ?? 1; x.lineCap = x.lineJoin = "round"
      x.stroke(pathOf(s.d))
    }
    x.restore()
  }
}
function strokes(x: Ctx, list: Stroke[]) {
  for (const s of list) {
    const p = new Path2D(s.d)
    if (s.fill) { x.fillStyle = s.fill; x.fill(p) }
    if (!s.stroke) continue
    x.globalAlpha = s.o ?? 1; x.strokeStyle = s.stroke; x.lineWidth = s.w ?? 1; x.lineCap = s.cap ? "round" : "butt"; x.lineJoin = "round"
    x.setLineDash(s.dash ? s.dash.split(" ").map(Number) : [])
    x.stroke(p)
    x.globalAlpha = 1
  }
  x.setLineDash([])
}
/** a canvas of w × h px, painted before it is seen; `w` and `h` may be parts of px */
function Canvas({ w, h, paint, on, gone }: { w: number; h: number; paint: (x: Ctx) => void; on: unknown[]; /** not seen: give its memory back */ gone?: boolean }) {
  const el = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = el.current!, k = window.devicePixelRatio || 1, x = c.getContext("2d")
    if (!x) return
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k)
    c.style.width = `${c.width / k}px`; c.style.height = `${c.height / k}px`
    x.scale(k, k)
    paint(x)
  }, [w, h, ...on]) // eslint-disable-line react-hooks/exhaustive-deps
  // Safari gives a canvas back late: an empty one costs nothing until then
  useLayoutEffect(() => { const c = el.current!; return () => { c.width = c.height = 0 } }, [])
  useLayoutEffect(() => { if (gone) { const c = el.current!; c.width = c.height = 0 } }, [gone])
  return <canvas ref={el} style={{ position: "absolute", left: 0, top: 0, display: "block" }} />
}

export const Drawing = memo(function Drawing({ d, look, gone }: { d: Drawn; look: QuestLook; icons: string; rough?: boolean; gone?: boolean }) {
  return <Canvas w={d.w} h={d.h} on={[d, look]} gone={gone} paint={(x) => {
    measure()
    for (const g of d.glows) for (const m of [1.9, 1.6]) {
      const r = g.r * m, c = look.area[g.color], f = x.createRadialGradient(g.x, g.y, 0, g.x, g.y, r)
      f.addColorStop(0, alpha(c, look.glowK)); f.addColorStop(1, alpha(c, 0))
      x.fillStyle = f; x.beginPath(); x.arc(g.x, g.y, r, 0, 2 * Math.PI); x.fill()
    }
    strokes(x, d.under)
    const grey = later(look)
    for (const p of d.icons) { x.save(); x.translate(p.x, p.y); x.scale(p.k, p.k); icon(x, iconName(p.icon), p.off ? grey : undefined); x.restore() }
    strokes(x, d.over)
  }} />
})

export function CloudPicture({ w, h, list, look }: { w: number; h: number; list: Cloud[]; look: QuestLook }) {
  return <Canvas w={w} h={h} on={[look, JSON.stringify(list)]} paint={(x) => {
    for (const l of list) {
      const c = look.cloud[l.color], g = x.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, alpha(c, look.cloudK[0])); g.addColorStop(0.5, alpha(c, look.cloudK[1])); g.addColorStop(1, alpha(c, 0))
      x.save(); x.translate(l.x, l.y); x.scale(l.rx, l.ry); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 2 * Math.PI); x.fill(); x.restore()
    }
  }} />
}
