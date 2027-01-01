import { useState } from "react"
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg"
import { phasePath } from "../lib/moon"
import { ACCENT } from "../lib/themes"
import { useTheme } from "./ThemeProvider"

/** thin line icons on a 24 grid */
const PATHS = {
  filter: "M4 5h16l-6 8v6l-4-2v-4z",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  sessions: "M4 6h16M4 12h16M4 18h16",
  // the quest book (EV0-149): its flag, the whole map, to what is ready
  quest: "M5 4v17M5 5c5-3 8 3 14 0v9c-6 3-9-3-14 0",
  fit: "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5",
  aim: "M12 2v4M12 18v4M2 12h4M18 12h4M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0",
  sound: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11",
  // an agent: a plug
  plug: "M9 3v5M15 3v5M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0zM12 17v4",
  tag: "M9 4L7 20M17 4l-2 16M4.5 9h16M3.5 15h16",
  chat: "M5 5h14v10h-8l-4 4v-4H5z",
  /** two stacked rounded boxes (the Sessions layout) */
  boxes: "M6 4h12a2 2 0 0 1 2 2v2.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM6 13.5h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.5a2 2 0 0 1 2-2z",
  /** a luggage tag (the Tags layout) */
  label: "M4 5.8v5.1c0 .6.2 1.1.6 1.5l7 7a2 2 0 0 0 2.8 0l5-5a2 2 0 0 0 0-2.8l-7-7c-.4-.4-.9-.6-1.5-.6H5.8C4.8 4 4 4.8 4 5.8zM8.4 8.4h.01",
  calendar: "M5 6h14v13H5zM5 10h14M9 4v3M15 4v3",
  down: "M6 9l6 6 6-6",
  chev: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  back: "M15 5l-7 7 7 7",
  up: "M12 19V5M6 11l6-6 6 6",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  edit: "M4 20l1-4L16.5 4.5l3 3L8 19zM14 7l3 3",
  trash: "M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7",
  /** a box with a lid (the Chats look: tuck away) */
  tuck: "M4 5h16v4H4zM5.5 9v8.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9M10 13h4",
  undo: "M8.5 5.5L4.5 9.5l4 4M4.5 9.5H14a5 5 0 0 1 0 10h-3",
  done: "M7.8 12.2l2.9 2.9 5.5-6",
  shuffle: "M4 7h3l9 10h4M4 17h3l2.5-2.8M13.5 9.8L16 7h4M18 5l2 2-2 2M18 15l2 2-2 2",
  numbers: "M10.5 6.75h9.75M10.5 17.25h9.75M3.9 4.8l1.5-1v6M3.6 15.3c.3-1.5 2.85-1.5 2.85.15 0 1.2-2.85 2.4-2.85 4.05h3",
  checklist: "M3.3 6.9l1.65 1.65 3-3.45M3.3 16.8l1.65 1.65 3-3.45M12 6.75h8.25M12 16.8h8.25",
  // a text cursor between two marks: select part of the words
  textSelect: "M9.5 4.5c1.5 0 2.5.8 2.5 2v11c0 1.2-1 2-2.5 2M14.5 4.5c-1.5 0-2.5.8-2.5 2M14.5 19.5c-1.5 0-2.5-.8-2.5-2M10.2 12h3.6M4.5 8.5v7M19.5 8.5v7",
  // an arrow to a bar: move the note to today
  toDay: "M4 12h11M11 7.5l4.5 4.5-4.5 4.5M20 5v14",
  link: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  // the "/" commands
  heading: "M6.5 5.5v13M17.5 5.5v13M6.5 12h11",
  quote: "M5.5 6v12M10.5 8.5h9M10.5 12h9M10.5 15.5h5.5",
  code: "M9 7.5L4.5 12 9 16.5M15 7.5l4.5 4.5-4.5 4.5",
  rule: "M4 12h16M8 6.5h8M8 17.5h8",
  // the menu: the three pages, then the settings
  notes: "M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 9h7M8.5 12.5h7M8.5 16h4",
  board: "M4.2 9.2a4.6 4.6 0 1 0 9.2 0a4.6 4.6 0 1 0-9.2 0M13.6 15.6a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0-6.2 0M6.4 18.2a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0-3.4 0",
  recap: "M5 19v-8M12 19V5M19 19v-6",
  globe: "M3.8 12a8.2 8.2 0 1 0 16.4 0a8.2 8.2 0 1 0-16.4 0M3.8 12h16.4M12 3.8c2.6 2.4 3.8 5.2 3.8 8.2s-1.2 5.8-3.8 8.2c-2.6-2.4-3.8-5.2-3.8-8.2s1.2-5.8 3.8-8.2z",
  person: "M8.4 8.5a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0M4.8 19.6c1-3.6 3.8-5.4 7.2-5.4s6.2 1.8 7.2 5.4",
  // files on a note
  clip: "M19.5 11.5l-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5l8.2-8.2a3.1 3.1 0 0 1 4.4 4.4l-8.1 8.1a1.6 1.6 0 0 1-2.3-2.3l7.2-7.2",
  file: "M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20zM14 3.5v4h4",
  download: "M12 4v11M7.5 11L12 15.5 16.5 11M5 19.5h14",
  image: "M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM4.5 16L9 11.5l4 4 2.5-2.5 4 4M16.3 9.5a1.3 1.3 0 1 1-2.6 0 1.3 1.3 0 0 1 2.6 0z",
  camera: "M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20v10H4zM15.2 13a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0z",
  // planning: important (starOn = the same star, filled), it comes again, a clock time
  star: "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z",
  repeat: "M5 11V9.5A3.5 3.5 0 0 1 8.5 6H18M15.5 3.5L18 6l-2.5 2.5M19 13v1.5a3.5 3.5 0 0 1-3.5 3.5H6M8.5 20.5L6 18l2.5-2.5",
  clock: "M3.8 12a8.2 8.2 0 1 0 16.4 0a8.2 8.2 0 1 0-16.4 0M12 7.4V12l3.1 1.9",
  // a reminder's alert
  bell: "M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.7 1.8H4.5zM10 20.3a2.1 2.1 0 0 0 4 0",
  // phones: the side menu's button and its spans
  burger: "M5 9h14M5 15h9",
  spanDay: "M6 4.5h12a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5zM8 9h8M8 12.5h8M8 16h5",
  spanWeek: "M6 5h12a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 18 19H6a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 6 5zM9.5 5v14M14.5 5v14",
  spanMonth: "M6 4.5h12a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5zM4.5 9.5h15M4.5 14.5h15M9.5 4.5v15M14.5 4.5v15",
  spanAll: "M5 6.5h14M5 12h14M5 17.5h14",
  // the Chats look (EV0-142): a chat, kept at the top, files, settings
  chats: "M12 4.5c-4.7 0-8.5 3-8.5 7 0 2.2 1.2 4.2 3 5.5L6 20.5l3.8-2c.7.1 1.4.2 2.2.2 4.7 0 8.5-3.1 8.5-7.1s-3.8-7.1-8.5-7.1z",
  pin: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7",
  folder: "M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  dates: "M7 5.5h10a3 3 0 0 1 3 3V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8.5a3 3 0 0 1 3-3zM4 10h16M8.5 3v4M15.5 3v4",
  todo: "M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M8.3 12.3l2.6 2.6 4.8-5.3",
  hash: "M9 4L7 20M17 4l-2 16M4.5 9h16M3.5 15h16",
  settings: "M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M6 18l1.6-1.6M16.4 7.6L18 6",
} as const
export type IconName = keyof typeof PATHS | "search" | "copy" | "google" | "look" | "starOn"

/** Classic's own drawings of some of them, on a 16 grid */
const CLASSIC: Partial<Record<IconName, string>> = {
  search: "M11.3 7a4.3 4.3 0 1 1-8.6 0a4.3 4.3 0 1 1 8.6 0M10.2 10.2 13.5 13.5",
  filter: "M2.6 3.4h10.8L9.3 8.3v4.3H6.7V8.3Z",
  calendar: "M4.5 3h7a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM2.5 6.5h11M5.5 1.8v2.4M10.5 1.8v2.4",
  list: "M6 4.5h7.5M6 8h7.5M6 11.5h7.5M3 4.5h.01M3 8h.01M3 11.5h.01",
  sessions: "M4.1 2.5h7.8a1.6 1.6 0 0 1 1.6 1.6v1.3a1.6 1.6 0 0 1-1.6 1.6H4.1a1.6 1.6 0 0 1-1.6-1.6V4.1a1.6 1.6 0 0 1 1.6-1.6ZM4.1 9h7.8a1.6 1.6 0 0 1 1.6 1.6v1.3a1.6 1.6 0 0 1-1.6 1.6H4.1a1.6 1.6 0 0 1-1.6-1.6v-1.3A1.6 1.6 0 0 1 4.1 9Z",
  chat: "M3 4.2c0-.9.7-1.7 1.7-1.7h6.6c1 0 1.7.8 1.7 1.7v4.6c0 .9-.7 1.7-1.7 1.7H7.2L4.4 13v-2.5c-.8-.1-1.4-.8-1.4-1.7Z",
  boxes: "M4.1 2.5h7.8a1.6 1.6 0 0 1 1.6 1.6v1.3a1.6 1.6 0 0 1-1.6 1.6H4.1a1.6 1.6 0 0 1-1.6-1.6V4.1a1.6 1.6 0 0 1 1.6-1.6ZM4.1 9h7.8a1.6 1.6 0 0 1 1.6 1.6v1.3a1.6 1.6 0 0 1-1.6 1.6H4.1a1.6 1.6 0 0 1-1.6-1.6v-1.3A1.6 1.6 0 0 1 4.1 9Z",
  label: "M2.8 3.9v3.4c0 .4.2.8.5 1.1l4.6 4.6c.5.5 1.3.5 1.8 0l3.2-3.2c.5-.5.5-1.3 0-1.8L8.3 3.4c-.3-.3-.7-.5-1.1-.5H3.8c-.6 0-1 .4-1 1ZM5.6 5.7h.01",
  tag: "M2.8 3.9v3.4c0 .4.2.8.5 1.1l4.6 4.6c.5.5 1.3.5 1.8 0l3.2-3.2c.5-.5.5-1.3 0-1.8L8.3 3.4c-.3-.3-.7-.5-1.1-.5H3.8c-.6 0-1 .4-1 1ZM5.6 5.7h.01",
  shuffle: "M12.8 8a4.8 4.8 0 1 1-1.6-3.6M11.6 1.8 11.4 4.6 8.6 4.4",
  up: "M8 13V3M3.5 7.5 8 3l4.5 4.5",
}

export function Icon({ name, size = 18, color, sw = 1.7 }: { name: IconName; size?: number; color?: string; sw?: number }) {
  const { ink, classic } = useTheme()
  const p = { stroke: color ?? ink, strokeWidth: name === "more" ? sw * 1.7 : sw, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
  if (name === "google") return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path d="M15.2 8.2c0-.6-.1-1.1-.2-1.6H8v3h4a3.5 3.5 0 0 1-1.5 2.3v1.9h2.4c1.5-1.3 2.3-3.3 2.3-5.6Z" fill="#4285F4" />
      <Path d="M8 15.5c2 0 3.7-.7 4.9-1.8l-2.4-1.9c-.7.5-1.5.7-2.5.7-1.9 0-3.6-1.3-4.2-3.1H1.3v1.9A7.4 7.4 0 0 0 8 15.5Z" fill="#34A853" />
      <Path d="M3.8 9.4a4.4 4.4 0 0 1 0-2.8V4.7H1.3a7.4 7.4 0 0 0 0 6.6l2.5-1.9Z" fill="#FBBC05" />
      <Path d="M8 3.5c1.1 0 2.1.4 2.9 1.1l2.1-2.1A7.4 7.4 0 0 0 1.3 4.7l2.5 1.9C4.4 4.8 6.1 3.5 8 3.5Z" fill="#EA4335" />
    </Svg>
  )
  const old = classic && CLASSIC[name]
  if (old) return <Svg width={size} height={size} viewBox="0 0 16 16"><Path d={old} {...p} strokeWidth={sw === 1.7 ? 1.5 : sw / 1.5} /></Svg>
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === "search" ? <><Circle cx="11" cy="11" r="6.5" {...p} /><Path d="M16 16l4.5 4.5" {...p} /></>
        : name === "copy" ? <><Rect x="8" y="8" width="11" height="11" rx="2" {...p} /><Path d="M5 15V5h10" {...p} /></>
        : name === "done" ? <><Circle cx="12" cy="12" r="9" {...p} /><Path d={PATHS.done} {...p} /></>
        : name === "look" ? <><Circle cx="12" cy="12" r="8.2" {...p} /><Path d="M12 3.8a8.2 8.2 0 0 0 0 16.4z" fill={p.stroke} /></>
        : name === "starOn" ? <Path d={PATHS.star} {...p} fill={p.stroke} />
        : <Path d={PATHS[name]} {...p} />}
    </Svg>
  )
}

// every drawing gets its own gradient id: the same id on a hidden page would leave the visible one without a colour
let ids = 0
export const useSvgId = (name: string) => useState(() => `${name}${++ids}`)[0]

/** the one accent, bottom → top */
export const AccentGradient = ({ id }: { id: string }) => (
  <LinearGradient id={id} x1="0" y1="1" x2="0" y2="0">
    <Stop offset="0" stopColor={ACCENT[0]} /><Stop offset="0.5" stopColor={ACCENT[1]} /><Stop offset="1" stopColor={ACCENT[2]} />
  </LinearGradient>
)
export function AccentCheck({ size = 18 }: { size?: number }) {
  const id = useSvgId("ck")
  if (useTheme().classic) return <Icon name="check" size={16} sw={2.4} />
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Defs><AccentGradient id={id} /></Defs>
      <Path d={PATHS.check} stroke={`url(#${id})`} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}
export function AccentDot({ size = 7 }: { size?: number }) {
  const id = useSvgId("dt")
  if (useTheme().classic) return <Icon name="check" size={16} sw={2.4} />
  return (
    <Svg width={size} height={size}>
      <Defs><AccentGradient id={id} /></Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  )
}

/** a moon phase: thin ring, the lit part filled. f = 0 (empty) … 1 (full) */
export function Phase({ r = 4.5, f, color, ring }: { r?: number; f: number; color?: string; ring?: string }) {
  const t = useTheme()
  const s = 2 * r + 2
  return (
    <Svg width={s} height={s} viewBox={`${-r - 1} ${-r - 1} ${s} ${s}`}>
      <G>
        <Circle r={r} fill="none" stroke={ring ?? t.ring} strokeWidth={1} />
        {f > 0 && <Path d={phasePath(r, f)} fill={color ?? t.ink} />}
      </G>
    </Svg>
  )
}
