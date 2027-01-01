/** What the quest map draws for one place of the camera (EV0-149, pure): everything alike in ONE path (all done rings of a
 *  size, all faint lines ...), so 300 quests are some forty shapes and an icon each. Only what is in sight, in px of the
 *  drawing itself. */
import { boxOf, UNIT, type AreaColor, type Book, type Cam, type Quest, type QuestShape } from "./quests"

export type MapLook = {
  dark: boolean; bg: string; ink: string; sub: string; plate: string; plateOff: string; ringOff: string; tick: string; tickBack: string
  area: Record<AreaColor, string>
}
export type Stroke = { key: string; d: string; fill?: string; stroke?: string; w?: number; o?: number; dash?: string; cap?: true }
export type Put = { icon: string; x: number; y: number; k: number; off: boolean }
/** a line to a ready quest, for the spark that runs along it */
export type Run = { key: string; x1: number; y1: number; x2: number; y2: number; color: string }
export type Drawn = { w: number; h: number; under: Stroke[]; icons: Put[]; over: Stroke[]; glows: { key: string; x: number; y: number; r: number; color: AreaColor; big: boolean }[]; runs: Run[] }

const f1 = (v: number) => String(Math.round(v * 10) / 10), f2 = (v: number) => String(Math.round(v * 100) / 100)

// ---- shapes ----
type P = [number, number]
const SIDES = { hexagon: [6, 1.12, Math.PI / 6, 0.2], pentagon: [5, 1.17, -Math.PI / 2, 0.14] } as const
function gear(r: number): P[] {
  const n = 10, out: P[] = []
  for (let i = 0; i < n * 10; i++) {
    const a = (i / (n * 10)) * 2 * Math.PI - Math.PI / 2, k = r * (1 + 0.055 * Math.tanh(3 * Math.cos(a * n + (Math.PI / 2) * n)))
    out.push([Math.cos(a) * k, Math.sin(a) * k])
  }
  return out
}
/** the outline as points, for the ring that fills with the steps */
export function outline(form: QuestShape, r: number): P[] {
  if (form === "gear") return gear(r)
  if (form === "circle") return Array.from({ length: 72 }, (_, i): P => { const a = Math.PI + (i / 72) * 2 * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r] })
  const bend = (a: P, c: P, b: P): P[] => [0, 0.25, 0.5, 0.75, 1].map((u) => [0, 1].map((i) => (1 - u) ** 2 * a[i] + 2 * (1 - u) * u * c[i] + u * u * b[i]) as P)
  if (form === "square") {
    const k = 0.78 * r
    return ([[[-k, -r], [-r, -r], [-r, -k]], [[k, -r], [r, -r], [r, -k]], [[r, k], [r, r], [k, r]], [[-k, r], [-r, r], [-r, k]]] as [P, P, P][]).flatMap(([a, c, b], i) => (i === 0 ? bend(b, c, a) : bend(a, c, b)))
  }
  const [n, big, turn, cut] = SIDES[form], p = Array.from({ length: n }, (_, i): P => { const a = turn + (i * 2 * Math.PI) / n; return [Math.cos(a) * r * big, Math.sin(a) * r * big] })
  const mid = (u: P, v: P): P => [u[0] + (v[0] - u[0]) * cut, u[1] + (v[1] - u[1]) * cut]
  return p.flatMap((c, i) => bend(mid(c, p[(i + n - 1) % n]), c, mid(c, p[(i + 1) % n])))
}
/** a shape's path around x, y */
export function shapePath(form: QuestShape, r: number, x = 0, y = 0): string {
  if (form === "circle") return `M${f2(x - r)} ${f2(y)}a${f2(r)} ${f2(r)} 0 1 1 ${f2(2 * r)} 0a${f2(r)} ${f2(r)} 0 1 1 ${f2(-2 * r)} 0Z`
  return `M${outline(form, r).map(([a, b]) => `${f2(x + a)} ${f2(y + b)}`).join("L")}Z`
}
/** the first `part` of a shape's outline */
export function partPath(form: QuestShape, r: number, part: number, x = 0, y = 0): string {
  if (part <= 0) return ""
  if (part >= 1) return shapePath(form, r, x, y)
  if (form === "circle") { const a = Math.PI + part * 2 * Math.PI; return `M${f2(x - r)} ${f2(y)}A${f2(r)} ${f2(r)} 0 ${part > 0.5 ? 1 : 0} 1 ${f2(x + Math.cos(a) * r)} ${f2(y + Math.sin(a) * r)}` }
  const p = outline(form, r); p.push(p[0])
  const len = p.slice(1).map((b, i) => Math.hypot(b[0] - p[i][0], b[1] - p[i][1]))
  let left = len.reduce((a, b) => a + b, 0) * part, d = `M${f2(x + p[0][0])} ${f2(y + p[0][1])}`
  for (let i = 0; i < len.length && left > 0; i++) {
    const u = Math.min(1, left / len[i])
    d += `L${f2(x + p[i][0] + (p[i + 1][0] - p[i][0]) * u)} ${f2(y + p[i][1] + (p[i + 1][1] - p[i][1]) * u)}`
    left -= len[i]
  }
  return d
}
/** the green tick at a quest's upper right */
export const tickPath = (r: number, x = 0, y = 0) => `M${f2(x + r * 0.42)} ${f2(y - r * 0.74)}l${f2(r * 0.2)} ${f2(r * 0.22)}l${f2(r * 0.42)}-${f2(r * 0.5)}`
export const ringWidth = (r: number) => Math.max(0.9, Math.min(2, r * 0.06))
export const ICON_K = 0.0172

/** the outer ring of a big quest: dots, or (ready) six long dashes that turn */
export const outerDash = (r: number, ready: boolean) => { const w = ringWidth(r); return ready ? `${f2(r * 0.9)} ${f2(r * 0.461)}` : `${f2(w * 0.8)} ${f2((r * 1.3 * 2 * Math.PI) / 36 - w * 0.8)}` }

/** one quest by itself (a panel, a card): the same strokes the map draws */
export function faceOf(q: Pick<Quest, "form" | "big" | "color" | "part">, state: 0 | 1 | 2, r: number, look: MapLook, o: { x?: number; y?: number; tick?: boolean; spin?: boolean } = {}): { under: Stroke[]; over: Stroke[] } {
  const g = new Groups()
  face(g, q, state, r, o.x ?? 0, o.y ?? 0, look, !o.spin)
  if (o.tick && state === 2) tick(g, r, o.x ?? 0, o.y ?? 0, look)
  return { under: g.take((k) => !k.startsWith("t")), over: g.take((k) => k.startsWith("t")) }
}

class Groups {
  m = new Map<string, Stroke>()
  add(key: string, d: string, s: Omit<Stroke, "key" | "d">) { const g = this.m.get(key); if (g) g.d += d; else this.m.set(key, { key, d, ...s }) }
  take(f: (k: string) => boolean) { return [...this.m.values()].filter((s) => s.d && f(s.key)) }
}
function face(g: Groups, q: Pick<Quest, "form" | "big" | "color" | "part">, s: 0 | 1 | 2, r: number, x: number, y: number, look: MapLook, outer: boolean) {
  const w = ringWidth(r), d = shapePath(q.form, r, x, y), c = look.area[q.color], size = f1(r)
  g.add(s ? "a-on" : "a-off", d, { fill: s ? look.plate : look.plateOff })
  if (s === 1) {
    g.add(`b-${q.color}-${size}`, d, { stroke: c, w: w * 2, o: 0.38 })
    const p = partPath(q.form, r, q.part, x, y)
    if (p) g.add(`c-${q.color}-${size}`, p, { stroke: c, w: w * 2.1, cap: true })
  } else g.add(`b-${s}-${size}`, d, { stroke: s ? look.ink : look.ringOff, w, o: s ? 0.92 : 0.7 })
  if (q.big && (outer || s !== 1)) g.add(`d-${s}-${s === 1 ? q.color : ""}-${size}`, shapePath("circle", r * 1.3, x, y), { stroke: s === 1 ? c : s ? look.ink : look.ringOff, w: w * 0.8, o: s ? 0.55 : 0.35, dash: outerDash(r, s === 1) })
}
function tick(g: Groups, r: number, x: number, y: number, look: MapLook) {
  const d = tickPath(r, x, y), size = f1(r)
  g.add(`t1-${size}`, d, { stroke: look.tickBack, w: r * 0.34, cap: true })
  g.add(`t2-${size}`, d, { stroke: look.tick, w: Math.max(1.3, r * 0.16), cap: true })
}

/** from edge to edge of two quests */
export function between(a: Quest, b: Quest, at: (q: Quest) => P, z: number): [number, number, number, number] {
  const [x1, y1] = at(a), [x2, y2] = at(b), dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, s = (a.reach * z) / L, e = 1 - (b.reach * z) / L
  return [x1 + dx * s, y1 + dy * s, x1 + dx * e, y1 + dy * e]
}
const seg = (v: number[]) => `M${f1(v[0])} ${f1(v[1])}L${f1(v[2])} ${f1(v[3])}`
export const lineWidth = (z: number) => Math.max(0.8, 1.2 * Math.sqrt(z))

/** the map for the camera `cam`, in a drawing of w × h whose middle is the camera's spot. `hold` = quests that are drawn as
 *  "later" for now though they are ready (the moment before they light up); `spins` = the ready big ones' rings are drawn
 *  by themselves (they turn) */
export function drawMap(b: Book, cam: Cam, w: number, h: number, look: MapLook, o: { hold?: ReadonlySet<string>; spins?: boolean } = {}): Drawn {
  const { z } = cam, at = (q: { x: number; y: number }): P => [(q.x * UNIT - cam.x) * z + w / 2, (q.y * UNIT - cam.y) * z + h / 2]
  const g = new Groups(), icons: Put[] = [], glows: Drawn["glows"] = [], runs: Run[] = [], W = lineWidth(z)
  const st = (q: Quest): 0 | 1 | 2 => (o.hold?.has(q.id) ? 0 : q.state)
  const cut = (v: number[]) => Math.max(v[0], v[2]) < 0 || Math.min(v[0], v[2]) > w || Math.max(v[1], v[3]) < 0 || Math.min(v[1], v[3]) > h
  for (const q of b.quests) {
    if (q.hidden) continue
    for (const k of q.needs) {
      const a = b.by.get(k)!, v = between(a, q, at, z)
      if (cut(v)) continue
      const on = a.state === 2, s = st(q)
      if (on && s === 1) {
        const c = look.area[q.color]
        g.add(`1-${q.color}`, seg(v), { stroke: c, w: W * 1.3 })
        runs.push({ key: `${k}>${q.id}`, x1: v[0], y1: v[1], x2: v[2], y2: v[3], color: c })
      } else g.add(on && s ? "0-on" : "0-off", seg(v), { stroke: look.ink, w: W, o: on && s ? 0.8 : look.dark ? 0.2 : 0.17 })
    }
  }
  for (const q of b.quests) {
    const [x, y] = at(q), r = q.r * z, far = q.reach * z * 1.5
    if (x < -far || x > w + far || y < -far || y > h + far) continue
    const s = st(q)
    face(g, q, s, r, x, y, look, !o.spins)
    icons.push({ icon: q.icon, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, k: Math.round(r * ICON_K * 1e4) / 1e4, off: !s })
    if (s === 2) tick(g, r, x, y, look)
    if (s === 1) glows.push({ key: q.id, x, y, r, color: q.color, big: q.big })
  }
  const order = (a: Stroke, c: Stroke) => (a.key < c.key ? -1 : 1)
  return { w, h, under: g.take((k) => !k.startsWith("t")).sort(order), icons, over: g.take((k) => k.startsWith("t")).sort(order), glows, runs }
}

// ---- when it is drawn anew ----
export type Room = { w: number; h: number; /** how much is drawn beyond the window on each side, as a part of it */ pad: number }
/** the room around the window: 0.3, less where the drawing (w × h at `density`) would be too big a picture */
export const padFor = (w: number, h: number, density: number, most = 24e6) => Math.max(0.1, Math.min(0.3, (Math.sqrt(most / (w * h * density * density)) - 1) / 2))
/** the drawing's size. An even number of px more than the window, so it lies on whole px around it */
export const drawnSize = (r: Room) => ({ w: r.w + 2 * Math.round(r.w * r.pad), h: r.h + 2 * Math.round(r.h * r.pad) })
/** the window has used up `part` of the room around the drawing made for `d`, or that drawing has grown soft */
export function past(d: Cam, c: Cam, r: Room, part: number): boolean {
  "worklet"
  const k = c.z / d.z, far = 0.5 + r.pad * part
  return k > 2.2 || r.w / 2 / k + Math.abs(c.x - d.x) * d.z > r.w * far || r.h / 2 / k + Math.abs(c.y - d.y) * d.z > r.h * far
}
/** while it moves a new drawing is begun here, before its edge is in sight */
export const SOON = 0.7
const alike = (d: Cam, c: Cam) => Math.abs(d.z / c.z - 1) < 0.002
/** the map rests at `c`: the drawing made for `d` still does, if it is as sharp and has room left for the next drag */
export const serves = (d: Cam, c: Cam, r: Room) => alike(d, c) && !past(d, { ...c, z: d.z }, r, 0.6)
/** where the map rests so that the drawing lies on whole px of the screen, and is sharp */
export function onPixels(d: Cam, c: Cam, density: number): Cam {
  const k = d.z * density, by = (v: number) => Math.round(v * k) / k
  return { x: d.x + by(c.x - d.x), y: d.y + by(c.y - d.y), z: d.z }
}
/** the place to draw for while the map moves: where it is going, if that drawing has the window in it already; else a little
 *  ahead of it, the way it came from the last one */
export function drawAhead(d: Cam, c: Cam, r: Room, goal: Cam | null): Cam {
  if (goal && !past(goal, c, r, SOON)) return goal
  const lead = (by: number, side: number) => Math.max(-1, Math.min(1, (by * c.z) / (side * r.pad))) * ((side * r.pad) / 2 / c.z)
  return { x: c.x + lead(c.x - d.x, r.w), y: c.y + lead(c.y - d.y, r.h), z: c.z }
}
/** about how far a flick rolls on, in px: what withDecay makes of its speed (px a second). Reanimated slows it by the whole
 *  time since the start at every frame, so it ends like a bell curve, not like an exponential */
export function rollsOn(speed: number, deceleration: number): number {
  "worklet"
  return (speed / 2000) * Math.sqrt((2 * Math.PI * (1000 / 60)) / (0.1 * (1 - deceleration)))
}

// ---- the sky ----
const rnd = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
/** a tile of stars, by brightness; drawn 2 × 2 so it can move on for ever */
export function stars(n: number, w: number, h: number, seed: number): { o: number; d: string }[] {
  const d = ["", "", ""]
  for (let i = 0; i < n; i++) {
    const q = rnd(i + seed + 900), x = rnd(i + seed) * w, y = rnd(i + seed + 500) * h, r = 0.5 + q * 1.1
    for (const ox of [0, w]) for (const oy of [0, h]) d[Math.min(2, Math.floor(q * 3))] += `M${f1(x + ox - r)} ${f1(y + oy)}a${f2(r)} ${f2(r)} 0 1 0 ${f2(2 * r)} 0a${f2(r)} ${f2(r)} 0 1 0 ${f2(-2 * r)} 0Z`
  }
  return d.map((x, i) => ({ o: [0.25, 0.39, 0.53][i], d: x }))
}
/** the soft colour behind the areas (grid units). Neighbours of one colour share a cloud: two over each other would shine */
export type Cloud = { color: AreaColor; x: number; y: number; rx: number; ry: number }
export function clouds(b: Book): Cloud[] {
  const out: Cloud[] = []
  for (const a of b.areas) {
    const box = boxOf(b.quests.filter((q) => q.area === a.id))
    let c: Cloud = { color: a.color, x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2, rx: Math.min(9.5, (box.x1 - box.x0) / 2 + 3.9), ry: Math.min(7, (box.y1 - box.y0) / 2 + 3.3) }
    for (let i = out.length - 1; i >= 0; i--) {
      const o = out[i]
      if (o.color !== c.color || Math.abs(o.x - c.x) > (o.rx + c.rx) * 0.45 || Math.abs(o.y - c.y) > (o.ry + c.ry) * 0.6) continue
      out.splice(i, 1)
      const x0 = Math.min(o.x - o.rx, c.x - c.rx), x1 = Math.max(o.x + o.rx, c.x + c.rx), y0 = Math.min(o.y - o.ry, c.y - c.ry), y1 = Math.max(o.y + o.ry, c.y + c.ry)
      c = { color: c.color, x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: ((x1 - x0) / 2) * 0.94, ry: ((y1 - y0) / 2) * 0.94 }
    }
    out.push(c)
  }
  return out
}
