/** the viewer's zoom (ui/Zoom): how big the picture is (k: 1 = fitted, up to 5) and how far it is moved (x, y, from
 *  the middle of the room). Plain maths here, so it can be tested; the fingers, the wheel and the keys are in ui/Zoom. */

export type Zoom = { k: number; x: number; y: number }
export const FIT: Zoom = { k: 1, x: 0, y: 0 }
export const MIN = 1, MAX = 5
/** the steps of the − and + buttons and keys */
export const STEPS = [1, 1.5, 2, 3, 4, 5]

/** zoomed at all (a hair over 1 counts as fitted) */
export const zoomed = (z: Zoom) => z.k > 1.01

export const clampK = (k: number) => (Number.isFinite(k) ? Math.max(MIN, Math.min(MAX, k)) : MIN)

/** the picture's size when fitted in the room (contain); the room's when the picture's size is not known */
export function fitted(roomW: number, roomH: number, w?: number, h?: number): { w: number; h: number } {
  if (!(roomW > 0 && roomH > 0)) return { w: 0, h: 0 }
  if (!w || !h || !(w > 0 && h > 0)) return { w: roomW, h: roomH }
  const s = Math.min(roomW / w, roomH / h)
  return { w: w * s, h: h * s }
}

/** keep the picture in sight: when it is bigger than the room it may move only until its edge meets the room's edge;
 *  when it is smaller (that way) it stays in the middle. The size stays within 1–5. */
export function clampZoom(z: Zoom, roomW: number, roomH: number, pic: { w: number; h: number }): Zoom {
  const k = clampK(z.k)
  if (k <= 1.001) return FIT
  const mx = Math.max(0, (pic.w * k - roomW) / 2), my = Math.max(0, (pic.h * k - roomH) / 2)
  const lim = (v: number, m: number) => (Number.isFinite(v) ? Math.max(-m, Math.min(m, v)) : 0)
  return { k, x: lim(z.x, mx), y: lim(z.y, my) }
}

/** to size k, keeping the spot under (px, py) where it is (px, py from the middle of the room): what was under the
 *  cursor or the fingers stays under them */
export function zoomAt(z: Zoom, k: number, px: number, py: number): Zoom {
  const k1 = clampK(k)
  const r = k1 / z.k
  return { k: k1, x: px - (px - z.x) * r, y: py - (py - z.y) * r }
}

/** the next step up (1) or down (-1) from k */
export function step(k: number, by: 1 | -1): number {
  if (by > 0) return STEPS.find((s) => s > k + 0.01) ?? MAX
  return [...STEPS].reverse().find((s) => s < k - 0.01) ?? MIN
}

/** a wheel turn (or a trackpad pinch, which browsers send as a wheel with ctrl) as a factor on the size */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean): number {
  const px = deltaMode === 1 ? deltaY * 40 : deltaMode === 2 ? deltaY * 800 : deltaY
  const d = Math.max(-300, Math.min(300, px))
  return Math.exp(-d * (pinch ? 0.01 : 0.002))
}

/** "Fit" or "250%" */
export const percent = (k: number) => `${Math.round(k * 100)}%`

/** two touches: how far apart, and their middle */
export function pinchOf(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}
