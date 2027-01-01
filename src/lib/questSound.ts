/** The quest book's sounds (EV0-152) are for the web only for now (questSound.web.ts): the apps are silent */
import type { Sound } from "./quests"

export const HAS_SOUNDS = false
export const useSounds = () => false
export const setSounds = (_on: boolean) => {}
/** the quest book is on screen: returns what ends it */
export const soundsReady = (): (() => void) => () => {}
export const play = (_s: Sound) => {}
