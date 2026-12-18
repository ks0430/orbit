/** the long press on an empty part of a note (NoteRow: useHold), when that is how its options open: what is NOT empty
 *  says so here. Web: buttons, links and boxes are known by their role, a tag chip by `data-solid`, and the words by where
 *  their letters really are; times are `data-quiet` (not the note's words: a press on them counts as empty).
 *  Apps: a touch on the words or on something to tap is marked on its way up to the row. */
import { Platform } from "react-native"

const web = Platform.OS === "web"
let mark = -1
const touched = { onTouchStart: (e: { nativeEvent: { timestamp: number } }) => { mark = e.nativeEvent.timestamp } }

/** on a view that is something of its own (a tag chip, a button, a box to tick) */
export const SOLID = (web ? { dataSet: { solid: "1" } } : touched) as object
/** on a note's text. Apps only: the web looks at the letters themselves */
export const WORDS = (web ? null : touched) as object | null
/** web: on a time beside the words */
export const QUIET = (web ? { dataSet: { quiet: "1" } } : null) as object | null
/** apps: did this touch begin on words or on something to tap? */
export const wasSolid = (e: { nativeEvent: { timestamp: number } }) => mark === e.nativeEvent.timestamp
