/** the part of a photo a round picture shows (ui/chats/PhotoCrop): plain maths, so it can be tested. Everything is
 *  measured in circles: k = 1 is the photo just covering the circle, x and y = how far its middle is from the circle's,
 *  in circle widths. So a place chosen in one room is the same place in a room of another size. */
import { MAX, zoomAt, type Zoom } from "./zoom"

/** the side of the square that is kept, at most (px): a smaller part keeps its own pixels, never more */
export const CROP_MAX = 720
/** zoomed in no further than this many of the photo's own pixels across the circle: the biggest round picture is 92 pt */
const LEAST = 240

export type Size = { w: number; h: number }
const short = (p: Size) => Math.max(1, Math.min(p.w, p.h))

/** the biggest zoom this photo bears: 5x, less for a small one, 1 (only moving) for a tiny one */
export const cropMost = (p: Size) => Math.max(1, Math.min(MAX, short(p) / LEAST))

/** no part of the circle is ever empty: the photo moves only until its edge meets the circle's */
export function clampCrop(z: Zoom, p: Size): Zoom {
  const k = Number.isFinite(z.k) ? Math.max(1, Math.min(cropMost(p), z.k)) : 1
  const lim = (v: number, side: number) => {
    const m = Math.max(0, ((side / short(p)) * k - 1) / 2)
    return Number.isFinite(v) ? Math.max(-m, Math.min(m, v)) || 0 : 0
  }
  return { k, x: lim(z.x, p.w), y: lim(z.y, p.h) }
}

/** to size k, what is at (px, py) stays there (from the circle's middle, in circle widths) */
export const zoomCrop = (z: Zoom, k: number, p: Size, px = 0, py = 0): Zoom => clampCrop(zoomAt(z, Math.min(cropMost(p), k), px, py), p)

/** the square around the circle in the photo's own pixels, and the side it is drawn at (never enlarged) */
export function cropRect(at: Zoom, p: Size): { x: number; y: number; side: number; out: number } {
  const z = clampCrop(at, p), real = short(p) / z.k, side = Math.max(1, Math.round(real))
  const from = (len: number, off: number) => Math.max(0, Math.min(len - side, Math.round((len - real) / 2 - off * real)))
  return { x: from(p.w, z.x), y: from(p.h, z.y), side, out: Math.min(CROP_MAX, side) }
}

/** the slider: 0 to 1 along it, each bit the same factor on the size */
export const slideOf = (k: number, most: number) => (most > 1 ? Math.max(0, Math.min(1, Math.log(k) / Math.log(most))) : 0)
export const slideTo = (s: number, most: number) => Math.pow(most, Math.max(0, Math.min(1, s)))

export const sameCrop = (a: Zoom, b: Zoom) => Math.abs(a.k - b.k) < 0.002 && Math.abs(a.x - b.x) < 0.002 && Math.abs(a.y - b.y) < 0.002
