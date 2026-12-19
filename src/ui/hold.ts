/** the long press on a note (NoteRow: useHold), when that is how its options open: anywhere on the note, its words too,
 *  but not on something of its own (a button, a link, a box to tick, a tag chip, a picture or a file), which says so
 *  here. Web: those are known by their role, a tag chip by `data-solid`, a picture or file by `data-file`; times are
 *  `data-quiet` (nothing to select there).
 *  Apps: a touch on something to tap is marked on its way up to the row.
 *  The system's own "select text" on a long press is off then (it would come up with the options and could not be put
 *  away): the options' Copy copies the note. */
import { Platform } from "react-native"
import { useTrayOpen } from "../lib/trayPref"

const web = Platform.OS === "web"
let mark = -1
const touched = { onTouchStart: (e: { nativeEvent: { timestamp: number } }) => { mark = e.nativeEvent.timestamp } }

/** on a view that is something of its own (a tag chip, a button, a box to tick) */
export const SOLID = (web ? { dataSet: { solid: "1" } } : touched) as object
/** web: on a time beside the words */
export const QUIET = (web ? { dataSet: { quiet: "1" } } : null) as object | null
/** apps: did this touch begin on something to tap? */
export const wasSolid = (e: { nativeEvent: { timestamp: number } }) => mark === e.nativeEvent.timestamp

/** may the system select a note's words on a long press? Not in the apps while a long press opens the options. The web
 *  keeps the mouse's selection; a finger's is switched off in CSS (app/_layout) */
export function useWordsSelectable(): boolean {
  const how = useTrayOpen()
  return web || how !== "press"
}
