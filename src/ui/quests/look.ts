/** The quest book's own two looks (EV0-148, round 11): a night sky on dark pages, a pale one on light pages. Everything
 *  on it is flat. The app's theme only says which of the two. */
import { useMemo } from "react"
import { contrast } from "../../lib/colour"
import type { MapLook } from "../../lib/questDraw"
import type { AreaColor } from "../../lib/quests"
import type { Tone } from "../../lib/themes"
import { useTheme } from "../ThemeProvider"

export type QuestLook = MapLook & {
  tone: Tone; rail: string; card: string; soft: string; hair: string; line: string; gold: string; ready: string; shadow: string; doneDot: string
  /** the soft colour behind the areas, and how strong */ cloud: Record<AreaColor, string>; cloudK: [number, number]; glowK: number; star: string; starK: number
}
const dark: QuestLook = {
  dark: true, bg: "#090B16", ink: "#F3F2EC", sub: "#9298B0", plate: "#1B2036", plateOff: "#12162A", ringOff: "#525A74", tick: "#7BE88F", tickBack: "#0B0F1C",
  area: { blue: "#7C9DFF", mint: "#7BF0B2", violet: "#B79BFF", amber: "#FFC76B", coral: "#FF9A8C" },
  rail: "#0D1020", card: "#12162A", soft: "#1D2136", hair: "rgba(255,255,255,0.1)", line: "#3A4060", gold: "#F5BE4B", ready: "#8FB8FF", shadow: "0px 10px 30px rgba(0,0,0,0.3)", doneDot: "#5FDB74",
  cloud: { blue: "#4A50D8", violet: "#6A45D0", mint: "#14806E", amber: "#9A5A20", coral: "#9A3358" }, cloudK: [0.36, 0.17], glowK: 0.13, star: "#FFFFFF", starK: 1,
  tone: { ink: "#F3F2EC", sub: "#9298B0", hair: "rgba(255,255,255,0.1)", bg: "#090B16", code: "rgba(255,255,255,0.1)", ring: "#62636D", dark: true },
}
const light: QuestLook = {
  dark: false, bg: "#F4F5FA", ink: "#101114", sub: "#6C6D76", plate: "#FFFFFF", plateOff: "#EEF0F6", ringOff: "#A9B0C6", tick: "#1F9A3D", tickBack: "#FFFFFF",
  area: { blue: "#3E6BFF", mint: "#12A566", violet: "#7A4DF0", amber: "#D98A0B", coral: "#E0523F" },
  rail: "#F0F0F1", card: "#FFFFFF", soft: "#E9EAF0", hair: "rgba(16,17,20,0.09)", line: "#D3D3D8", gold: "#E5A52B", ready: "#3E6BFF", shadow: "0px 8px 28px rgba(16,17,20,0.10)", doneDot: "#2BAA4A",
  cloud: { blue: "#9FB2FF", violet: "#C3AEFF", mint: "#8FE3D0", amber: "#FFD59A", coral: "#FFB5C0" }, cloudK: [0.42, 0.2], glowK: 0.085, star: "#5B6FA8", starK: 0.5,
  tone: { ink: "#101114", sub: "#64656E", hair: "rgba(16,17,20,0.09)", bg: "#F4F5FA", code: "rgba(16,17,20,0.055)", ring: "#AEAFB8", dark: false },
}
export function useQuestLook(): QuestLook {
  const on = useTheme().dark
  return useMemo(() => (on ? dark : light), [on])
}
/** the words on a button filled with an area's colour: dark in the dark look; white in the light one where that reads */
export const onArea = (c: string, look: Pick<QuestLook, "dark">) => (look.dark ? "#08130F" : contrast("#FFFFFF", c) >= 3 ? "#FFFFFF" : "#1B1204")
