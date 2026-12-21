/** the status bar (clock, signal, battery) on iOS while a Modal is open (EV0-103).
 *
 *  React Native's iOS Modal keeps the status bar style it read when it opened (which can be the dark "default" on a dark
 *  page, so the clock was black on the dark side menu) until JavaScript changes the style AFTER it opened, to a value
 *  different from the one at opening. So each modal goes through three steps:
 *  - before it opens: "default" (never one of the two a modal asks for, so the next step always counts as a change)
 *  - once it is shown: light or dark, whichever reads on the surface behind the clock
 *  - after it closes: the page's own style again
 *  Android and the web keep what they had: no steps there. */
export type BarStyle = "light" | "dark"
export type BarStep = BarStyle | "default"

/** light text on a dark surface, dark text on a light one */
export const barFor = (dark: boolean): BarStyle => (dark ? "light" : "dark")

export function modalBarSteps(surfaceDark: boolean, pageDark: boolean): { before: BarStep; shown: BarStyle; after: BarStyle } {
  return { before: "default", shown: barFor(surfaceDark), after: barFor(pageDark) }
}

/** how long the modal waits after "before" was sent, so the native side has it before the modal reads it */
export const MODAL_BAR_DELAY = 40
