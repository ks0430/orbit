/** the phone keyboard's look (EV0-103, Evelyn: always light, also on the dark themes).
 *  Every TextInput passes KEYBOARD. iOS's light keyboard is see-through, so on a black page it reads dark grey: while
 *  it is up, a light backing is painted under it (ui/Screen) so it reads as on a light page. Android and the web: none. */
export const KEYBOARD = { keyboardAppearance: "light" } as const

/** the backing under the keyboard: about the light page the keyboard was made for */
export const KEYBOARD_BACKING = "#F6F7F9"

/** iOS 26 draws the keyboard with round top corners; the backing follows, so no light corner shows beside it */
export function backingRadius(os: string, version: string | number): number {
  if (os !== "ios") return 0
  const major = typeof version === "number" ? version : parseInt(String(version), 10)
  return major >= 26 ? 26 : 0
}

/** is the backing drawn at all, and how tall (the keyboard's height as it slides; 0 = none) */
export function backingHeight(os: string, open: boolean, height: number): number {
  "worklet" // runs on the UI thread, frame by frame (ui/Screen)
  return os === "ios" && open && height > 0 ? height : 0
}
