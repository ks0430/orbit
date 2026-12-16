/** swiping a note (pure, also run on the UI thread): left opens its tray, right toggles done */
export const SLOP = 14 // sideways movement before it counts as a swipe (less than that: a tap or a scroll)
export const PULL = 50 // let go past this and it happens
export const HOLD = 350 // a finger resting this long (ms) before it moves is selecting text, not swiping

/** how far the words move for a pull of `dx`: with the finger up to the threshold, then they resist */
export function pull(dx: number): number {
  "worklet"
  const a = Math.abs(dx)
  const d = a <= PULL ? a : PULL + 18 * (1 - Math.exp(-(a - PULL) / 60))
  return dx < 0 ? -d : d
}

/** what letting go at `dx` does */
export function release(dx: number): "tray" | "done" | null {
  "worklet"
  return dx <= -PULL ? "tray" : dx >= PULL ? "done" : null
}

/** where the hint sits beside the words: their middle, or next to the finger on a note too tall to see whole */
export const hintAt = (y: number, height: number): number => (height <= 140 ? height / 2 : Math.min(Math.max(y, 18), height - 18))

/** the mouse: is a drag pulling the note to the left, selecting text, or is it too early to tell? `ms` = since the button went down */
export function drag(dx: number, dy: number, ms: number): "note" | "text" | "wait" {
  if (Math.abs(dy) > 12 || dx >= SLOP || ms > HOLD * 2) return "text"
  return dx <= -SLOP ? "note" : "wait"
}
