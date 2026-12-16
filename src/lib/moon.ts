/** moon phases (pure): status marks, the month calendar */
import type { Status } from "./notes"

/** SVG path of the lit part, centred on 0,0: a waxing moon lit from the right. f = 0 (new, "") … 1 (full) */
export function phasePath(r: number, f: number): string {
  if (f <= 0) return ""
  if (f >= 0.99) return `M0,${-r} A${r},${r} 0 1 1 0,${r} A${r},${r} 0 1 1 0,${-r}Z`
  const rx = Math.abs(1 - 2 * f) * r
  return `M0,${-r} A${r},${r} 0 0 1 0,${r} A${rx.toFixed(2)},${r} 0 0 ${f < 0.5 ? 0 : 1} 0,${-r}Z`
}

export const STATUS_PHASE: Record<Status, number> = { todo: 0, doing: 0.5, done: 1 }

/** a day's moon from its number of notes: 9 notes make a full moon; in a busier month the fullest days set the scale,
 *  so the phases still differ. One note is always a visible crescent. */
export function dayPhase(n: number, max: number): number {
  if (n <= 0) return 0
  const full = Math.max(9, max * 0.7)
  return Math.min(1, Math.max(0.14, Math.pow(n / full, full > 9 ? 0.7 : 1)))
}
