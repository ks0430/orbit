/** the quiet fills of the chat pages (EV0-142), as washes of the theme's ink, so they follow every theme, page colour and
 *  photo: the list's pane, the chat in use, round buttons and fields */
import { alpha, statusOn, type Theme } from "../../lib/themes"

export const paneOf = (th: Theme) => alpha(th.ink, th.dark ? 0.035 : 0.028)
export const selOf = (th: Theme) => alpha(th.ink, th.dark ? 0.1 : 0.08)
export const softOf = (th: Theme) => alpha(th.ink, th.dark ? 0.1 : 0.07)
/** "3 to do": the blue of Doing, as a word that reads on the page */
export const countOf = (th: Theme) => statusOn("doing", th).word

/** from this width on the list stands beside the chat with names; below it (a tablet upright) as pictures only */
export const LIST_FROM = 1000
/** from this width on the writing box has its two lines with the tools */
export const WIDE_BOX = 1240
