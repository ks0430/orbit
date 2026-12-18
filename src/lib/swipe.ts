/** swiping a note (pure, also run on the UI thread): left opens its options, right toggles done. With the "Long press"
 *  choice (lib/trayPref) a long press on an empty part of the note opens them instead, and a swipe left does nothing */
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

/** what letting go at `dx` does. `press` = the options open with a long press: a swipe left is nothing then */
export function release(dx: number, press = false): "tray" | "done" | null {
  "worklet"
  return dx <= -PULL ? (press ? null : "tray") : dx >= PULL ? "done" : null
}

// ---- the long press ----
export const LONG = 380 // held this long (ms) on an empty part of a note: its options open
export const STILL = 8 // moving further than this meanwhile is a scroll, a swipe or a selection: no long press
/** has the finger or the mouse left the spot it went down on? */
export const strayed = (dx: number, dy: number): boolean => Math.hypot(dx, dy) > STILL

export type Box = { left: number; right: number; top: number; bottom: number }
/** is the point on letters? `boxes` = where the lines of text really are (not the whole width of their paragraph), so
 *  the blank space after a short line is empty. A little slack, so the gap between two lines of one paragraph is not */
export const onLetters = (x: number, y: number, boxes: readonly Box[], slackX = 3, slackY = 4): boolean =>
  boxes.some((b) => b.right > b.left && x >= b.left - slackX && x <= b.right + slackX && y >= b.top - slackY && y <= b.bottom + slackY)

/** where the hint sits beside the words: their middle, or next to the finger on a note too tall to see whole */
export const hintAt = (y: number, height: number): number => (height <= 140 ? height / 2 : Math.min(Math.max(y, 18), height - 18))

/** the mouse: is a drag pulling the note to the left, selecting text, or is it too early to tell? `ms` = since the button went down */
export function drag(dx: number, dy: number, ms: number): "note" | "text" | "wait" {
  if (Math.abs(dy) > 12 || dx >= SLOP || ms > HOLD * 2) return "text"
  return dx <= -SLOP ? "note" : "wait"
}
