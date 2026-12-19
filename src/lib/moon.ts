/** moon phases (pure): the status marks */
import type { Status } from "./notes"

/** SVG path of the lit part, centred on 0,0: a waxing moon lit from the right. f = 0 (new, "") … 1 (full) */
export function phasePath(r: number, f: number): string {
  if (f <= 0) return ""
  if (f >= 0.99) return `M0,${-r} A${r},${r} 0 1 1 0,${r} A${r},${r} 0 1 1 0,${-r}Z`
  const rx = Math.abs(1 - 2 * f) * r
  return `M0,${-r} A${r},${r} 0 0 1 0,${r} A${rx.toFixed(2)},${r} 0 0 ${f < 0.5 ? 0 : 1} 0,${-r}Z`
}

export const STATUS_PHASE: Record<Status, number> = { todo: 0, doing: 0.5, done: 1 }
