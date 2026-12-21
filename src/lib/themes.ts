/**
 * Themes (pure): 12 elements, Clear Glass and the two Classics (the app's first look), and the tokens every screen draws with.
 * A "look" is what the user chose on the Appearance page (theme, background, element on / off); resolveTheme turns it into
 * colours. Unit-tested.
 */
import { contrast, isHex, lighten, luminance, rgb, shade, toHex } from "./colour"

export const SPACE = ["eclipse", "saturn", "pearl", "moon", "blackhole"] as const
export const CHEMISTRY = ["ink", "molecule", "reaction", "crystal", "ferrofluid", "soapfilm", "snow"] as const
export const THEME_IDS = [...SPACE, ...CHEMISTRY, "glass", "classic", "classic-grey"] as const
export type ThemeId = (typeof THEME_IDS)[number]

/** hero = [image size, distance from the right edge, top] beside the date on a 340pt wide phone (from the mockups);
 *  box = the element's body inside its image (0–1): x0, y0, x1, y1 (orbits, shadows and wisps may reach past it) */
export type ElementSpec = { hero: [number, number, number]; box: [number, number, number, number] }
export const ELEMENTS: Record<ThemeId, ElementSpec> = {
  eclipse: { hero: [168, 7, -4], box: [0.21, 0.21, 0.79, 0.79] },
  saturn: { hero: [172, 4, -2], box: [0.07, 0.29, 0.93, 0.71] },
  pearl: { hero: [166, 8, -3], box: [0.21, 0.21, 0.79, 0.79] },
  moon: { hero: [130, 10, 15], box: [0.1, 0.1, 0.9, 0.9] },
  blackhole: { hero: [204, -6, -18], box: [0.07, 0.26, 0.89, 0.7] },
  ink: { hero: [196, -6, -16], box: [0.28, 0.2, 0.88, 0.95] },
  molecule: { hero: [176, 4, -4], box: [0.11, 0.2, 0.9, 0.84] },
  reaction: { hero: [176, 6, -2], box: [0.17, 0.17, 0.83, 0.83] },
  crystal: { hero: [182, 4, -8], box: [0.19, 0.2, 0.81, 0.82] },
  ferrofluid: { hero: [176, 6, -8], box: [0.25, 0.1, 0.88, 0.74] },
  soapfilm: { hero: [176, 14, -6], box: [0.1, 0.14, 0.92, 0.82] },
  snow: { hero: [180, 8, -14], box: [0.07, 0.07, 0.93, 0.93] },
  glass: { hero: [150, 14, 6], box: [0.1, 0.1, 0.9, 0.9] },
  classic: { hero: [150, 14, 6], box: [0.1, 0.1, 0.9, 0.9] }, // not used: its two balls stand on the page (ui/Background)
  "classic-grey": { hero: [150, 14, 6], box: [0.1, 0.1, 0.9, 0.9] }, // no element at all
}

const LIGHT_INK = "#101114", DARK_INK = "#F2F2F5"
const PAGE: Record<ThemeId, string> = {
  eclipse: "#F8F8F9", saturn: "#F8F8F9", pearl: "#F6F4F1", moon: "#070708", blackhole: "#000000",
  ink: "#F8F8F9", molecule: "#F8F8F9", reaction: "#F8F8F9", crystal: "#F8F8F9", ferrofluid: "#F8F8F9",
  soapfilm: "#050506", snow: "#050506", glass: "#CDD2DB", classic: "#C9CFD8", "classic-grey": "#EDEEF1",
}
/** the small tiles on the Appearance page */
export const TILE: Record<ThemeId, string> = {
  ...PAGE, eclipse: "#EFEFF1", saturn: "#EFEFF1", pearl: "#F0EDE8", ink: "#EFEFF1", molecule: "#EFEFF1", reaction: "#EFEFF1", crystal: "#EFEFF1", ferrofluid: "#EFEFF1",
}

/** the one accent: bottom → top */
export const ACCENT = ["#35B8F5", "#3E6BFF", "#8C4DFF"] as const
export const CARET = "#3E6BFF"

// ---- the user's choice ----
export type BgMode = "theme" | "colour" | "photo"
export type Look = {
  theme: ThemeId
  bg: BgMode
  /** the custom page colour (#RRGGBB), used when bg = "colour" */
  colour: string
  /** the photo itself stays in this browser (lib/photo); here only how to draw it and its average colour */
  photo: { avg: string; blur: number; dim: number } | null
  element: boolean
  /** Classic and Classic Grey: the colour of the boxes (panels, bubbles, the writing box, round buttons, menus). "auto" =
   *  they follow the page (white, smoky on a dark page), or a #RRGGBB of the user's choice: light boxes on a dark photo */
  box: string
  /** every look: the colour of the chat bubbles. "auto" = soft grey on a dark page, dark on a light one; or a #RRGGBB of
   *  the user's choice. Only the bubbles: Classic's other boxes keep `box` */
  bubble: string
  /** every look: how the bubbles stand out (EV0-105). none = their colour alone (no line, whatever the page); lighter = a
   *  touch lighter (darker on a light page); glow = a faint halo; glass = see-through, lighter at the top */
  bubbleStyle: BubbleStyle
}
export const BUBBLE_STYLES = ["none", "lighter", "glow", "glass"] as const
export type BubbleStyle = (typeof BUBBLE_STYLES)[number]
export const DEFAULT_LOOK: Look = { theme: "eclipse", bg: "theme", colour: "#EDEFF4", photo: null, element: true, box: "auto", bubble: "auto", bubbleStyle: "none" }
export const PRESETS = ["#FFFFFF", "#F3EFE7", "#E9EEF1", "#EBE9F3", "#E7EDE6", "#F4E9E7", "#23262D", "#17181C"]
/** the box colours offered: Classic's own white, a soft grey and a warm white (calmer over a dark photo), Classic's own
 *  smoky dark and a deeper one */
export const BOX_LIGHT = "#FFFFFF", BOX_DARK = "#24272E"
export const BOX_PRESETS = [BOX_LIGHT, "#E9EBEF", "#F3EFE7", BOX_DARK, "#131417"]
/** the bubble colours offered: an off-white, a soft grey, a warm white, a soft blue, a slate and a deep one; each reads
 *  on a light page and on a dark one */
export const BUBBLE_PRESETS = ["#F5F6F8", "#E9EBEF", "#F3EFE7", "#DCE6FF", "#3A3D45", "#24272E"]

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d)
/** a saved look → a valid one (unknown themes, bad colours and missing parts fall back to the default) */
export function parseLook(saved: string | null | undefined): Look {
  let o: any = null
  try { o = saved ? JSON.parse(saved) : null } catch {}
  if (!o || typeof o !== "object") return DEFAULT_LOOK
  const p = o.photo && typeof o.photo === "object" && isHex(String(o.photo.avg)) ? { avg: String(o.photo.avg), blur: num(o.photo.blur, 0, 30, 0), dim: num(o.photo.dim, 0, 0.9, 0.45) } : null
  return {
    theme: (THEME_IDS as readonly string[]).includes(o.theme) ? o.theme : DEFAULT_LOOK.theme,
    bg: o.bg === "colour" || (o.bg === "photo" && p) ? o.bg : "theme",
    colour: isHex(String(o.colour)) ? String(o.colour) : DEFAULT_LOOK.colour,
    photo: p,
    element: o.element !== false,
    box: isHex(String(o.box)) ? String(o.box).toUpperCase() : "auto",
    bubble: isHex(String(o.bubble)) ? String(o.bubble).toUpperCase() : "auto",
    bubbleStyle: (BUBBLE_STYLES as readonly string[]).includes(o.bubbleStyle) ? o.bubbleStyle : "none",
  }
}

// ---- colours ----
/** a → b by f (0–1) */
export const mix = (a: string, b: string, f: number) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * f)) }
export const alpha = (c: string, a: number) => `rgba(${rgb(c).join(",")},${a})`

/** near-black or near-white text, whichever reads better on this page colour */
export function inkOn(page: string): string {
  const [soft, full] = contrast(LIGHT_INK, page) >= contrast(DARK_INK, page) ? [LIGHT_INK, "#000000"] : [DARK_INK, "#FFFFFF"]
  return contrast(soft, page) >= 4.6 ? soft : full // a mid-tone page needs all the contrast it can get
}

/** the quiet grey on this page: as soft as it can be while still reading well (4.5:1 where the page allows it) */
export function subOn(page: string, ink = inkOn(page), min = 4.55): string {
  // a touch of blue, like the mockups' grey
  for (let f = luminance(page) < 0.1 ? 0.46 : 0.52; f > 0; f -= 0.02) {
    const [r, g, b] = rgb(mix(ink, page, f)), c = toHex([r - 2, g, b + 6])
    if (contrast(c, page) >= min) return c
  }
  return ink
}

/** the colours of one surface: the page, or the inverse (the newest chat bubble, filled buttons) */
export type Tone = {
  ink: string
  /** times, tags, labels: quiet but readable */
  sub: string
  hair: string
  /** the surface itself as a solid hex, for contrast maths */
  bg: string
  /** inline code and code blocks */
  code: string
  /** quote bar, unticked boxes */
  ring: string
  dark: boolean
  /** a surface in a colour of the user's own (a chat bubble): what is hand-tuned for Classic's white and smoky glass gives
   *  way to colours derived from it (see onFill) */
  own?: boolean
}
/** the classic layout (ui/Classic, ui/ClassicViews): white frosted panels with their own colours, and smoky ones for what stands out */
export type Classic = {
  panel: Tone; smoke: Tone; /** the two balls */ orbs: boolean; /** Classic Grey: a flat page, solid panels with a small shadow */ flat: boolean
  /** the user chose the boxes' colour (look.box): the page no longer says whether they are light or dark, and `smoke`
   *  is their opposite (smoky on light boxes, white on dark ones), so what stands out still does */
  own: boolean
  /** that colour, when it is not one Classic draws anyway (its white, its smoky dark): the panels are filled with it (ui/Glass) */
  fill: string | null
  /** light glass over a dark page (only with a box colour chosen): where there is no live blur it is nearly solid, like
   *  the smoky glass, or the photo and the balls behind would show through it with hard edges */
  dense: boolean
}
export type Theme = Tone & {
  id: ThemeId
  surface: "flat" | "glass"
  stars: boolean
  element: boolean
  bgMode: BgMode
  page: string
  /** quiet chat bubbles (opaque) */
  soft: string
  softTone: Tone
  inverse: Tone
  /** bottom sheets and menus */
  sheet: string
  /** what covers the page behind a sheet */
  dim: string
  danger: string
  photo: Look["photo"]
  classic: Classic | null
  /** the chat bubbles, all alike (look.bubble): drawn in `bg`, nearly solid. Glass (look.bubbleStyle): `bg` is the
   *  see-through fill as it is seen on the page (its less readable end), so all the contrast maths still hold */
  bubble: Tone
  /** how the bubbles are drawn beyond their colour (look.bubbleStyle) */
  bubbleFace: BubbleFace
}
export type BubbleFace = {
  style: BubbleStyle
  /** glass: the see-through fill, top → bottom */
  glass: readonly [string, string] | null
  /** glass: a thin light line just inside the top edge */
  hi: string | null
  /** glow: a 1px ring and a soft halo, as a box-shadow list (CSS, and React Native's boxShadow on iOS and Android) */
  glow: string | null
}

const tone = (bg: string, ink = inkOn(bg), sub = subOn(bg, ink)): Tone => {
  const dark = luminance(bg) < luminance(ink)
  return { ink, sub, bg, dark, hair: alpha(ink, dark ? 0.13 : 0.09), code: alpha(ink, dark ? 0.1 : 0.055), ring: alpha(ink, dark ? 0.34 : 0.22) }
}

const CLASSIC_LIGHT: Tone = { ...tone("#F5F7F9", "#1C1F24", "#4A5160"), hair: "rgba(28,31,36,0.15)", ring: "rgba(28,31,36,0.28)" }
const CLASSIC_DARK: Tone = { ...tone("#1C1F24", "#FFFFFF", "#9AA2B0"), hair: "rgba(255,255,255,0.12)", code: "rgba(255,255,255,0.09)", ring: "rgba(255,255,255,0.45)" }
const FLAT_LIGHT: Tone = { ...CLASSIC_LIGHT, bg: "#FFFFFF", hair: "rgba(28,31,36,0.10)" }
const FLAT_DARK: Tone = { ...CLASSIC_DARK, bg: "#24272E" }

/** a chosen box colour as a surface: Classic's own ink, grey and lines where they read well on it, else derived ones */
function boxTone(c: string, flat: boolean): Tone {
  const like = tone(c).dark ? CLASSIC_DARK : flat ? FLAT_LIGHT : CLASSIC_LIGHT
  if (contrast(like.ink, c) < 7) return tone(c) // a mid-tone: all the contrast it can get
  const t = tone(c, like.ink, contrast(like.sub, c) >= 4.55 ? like.sub : subOn(c, like.ink))
  return { ...t, hair: like.hair, code: like.code, ring: like.ring }
}
/** Classic's boxes: they follow the page (`pick` null), or have the colour the user chose */
function boxes(pick: string | null, dark: boolean, flat: boolean): Pick<Classic, "panel" | "smoke" | "own" | "fill" | "dense"> {
  const light = flat ? FLAT_LIGHT : CLASSIC_LIGHT, smoky = flat ? FLAT_DARK : CLASSIC_DARK
  if (!pick) return { panel: dark ? smoky : light, smoke: CLASSIC_DARK, own: false, fill: null, dense: false }
  const usual = pick === BOX_LIGHT ? light : pick === BOX_DARK ? smoky : null
  const panel = usual ?? boxTone(pick, flat)
  return { panel, smoke: panel.dark ? light : CLASSIC_DARK, own: true, fill: usual ? null : pick, dense: dark }
}

/** the chat bubbles: the colour the user chose, or (auto) a soft grey on a dark page and a dark one on a light page */
function bubbles(pick: string | null, page: string, dark: boolean, soft: Tone, inverse: Tone, classic: boolean, flat: boolean): Tone {
  // the quiet grey with a margin: a glass bubble is a touch lighter (darker) at its top than its colour
  const firm = (t: Tone): Tone => (contrast(t.sub, t.bg) >= 5 ? t : { ...t, sub: subOn(t.bg, t.ink, 5) })
  if (pick) return firm({ ...(classic ? boxTone(pick, flat) : tone(pick)), own: true })
  if (!classic) return dark ? soft : inverse
  if (!dark) return flat ? FLAT_DARK : CLASSIC_DARK // Classic's smoky glass
  // a dark page: Classic's smoky glass would melt into it; a soft grey a step lighter than the page
  const grey = mix(page, "#FFFFFF", 0.13)
  return firm({ ...boxTone(grey, flat), own: true })
}

/** a bubble's tone on a new fill: its words stay where they read (4.5:1, the quiet grey 5:1), else derived ones */
function refit(b: Tone, bg: string, own: boolean | undefined): Tone {
  const ink = contrast(b.ink, bg) >= 4.5 ? b.ink : inkOn(bg)
  const sub = ink === b.ink && contrast(b.sub, bg) >= 5 ? b.sub : subOn(bg, ink, 5)
  return { ...b, bg, ink, sub, dark: luminance(bg) < luminance(ink), own }
}
/** the look's bubble style on the bubbles' tone (EV0-105): no outline in any of them, whatever the page */
export function bubbleStyled(b: Tone, style: BubbleStyle, page: string, dark: boolean, pageInk: string): { bubble: Tone; face: BubbleFace } {
  const face: BubbleFace = { style, glass: null, hi: null, glow: null }
  if (style === "lighter") return { bubble: refit(b, dark ? mix(b.bg, "#FFFFFF", 0.06) : mix(b.bg, "#000000", 0.04), b.own), face }
  if (style === "glow") {
    // a ring at 4% of the page's ink and a soft halo: light on a dark page, a cool grey shadow on a light one
    face.glow = `0px 0px 0px 1px ${alpha(pageInk, 0.04)}, 0px 6px 22px ${dark ? alpha(pageInk, 0.1) : "rgba(60,70,88,0.1)"}`
    return { bubble: b, face }
  }
  if (style === "glass") {
    const a = dark ? 0.84 : 0.8, top = mix(b.bg, "#FFFFFF", 0.09), bottom = mix(b.bg, "#FFFFFF", 0.04)
    face.glass = [alpha(top, a), alpha(bottom, a)]
    face.hi = b.dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.7)"
    // what the eye sees: the fill over the page. The words are checked against its less readable end
    const ends = [mix(page, top, a), mix(page, bottom, a)]
    const worst = (ink: string) => Math.min(...ends.map((e) => contrast(ink, e)))
    // the bubble's ink where it reads on both ends, else whichever reads best on both
    const ink = worst(b.ink) >= 4.5 ? b.ink : [...ends.map((e) => inkOn(e)), "#000000", "#FFFFFF"].sort((x, y) => worst(y) - worst(x))[0]
    const seen = ends.sort((x, y) => contrast(ink, x) - contrast(ink, y))[0]
    const t = refit({ ...b, ink }, seen, true)
    return { bubble: worst(t.sub) >= 4.5 ? t : { ...t, sub: ink }, face }
  }
  return { bubble: b, face }
}

export function resolveTheme(look: Look): Theme {
  const id = look.theme
  const flat = id === "classic-grey", classic = id === "classic" || flat
  const glass = id === "glass" || classic
  const custom = look.bg === "colour" ? look.colour : null
  const photo = look.bg === "photo" ? look.photo : null
  // a photo: its average colour, dimmed toward black or white (whichever side it is already on), stands in for the page
  let page = custom ?? PAGE[id]
  if (photo) page = mix(photo.avg, veil(photo.avg), photo.dim)
  const base = tone(page)
  if (glass && !custom && !photo) Object.assign(base, { ink: "#1C1F24", sub: "#464D5B", hair: "rgba(28,31,36,.13)" })
  const dark = base.dark
  // over a photo the parts differ from its average: keep the quiet text nearer to the ink
  if (photo) base.sub = mix(base.ink, page, 0.16)
  const sheet = dark ? mix(page, "#FFFFFF", luminance(page) < 0.02 ? 0.085 : 0.06) : "#FFFFFF"
  const soft = dark ? mix(page, "#FFFFFF", 0.105) : custom || photo ? mix(page, luminance(page) > 0.6 ? "#101114" : "#FFFFFF", luminance(page) > 0.6 ? 0.055 : 0.5) : id === "pearl" ? "#EBE8E3" : glass ? "#F1F3F6" : "#ECECEE"
  const softTone = tone(soft, undefined, subOn(soft)), inverse = tone(base.ink, page === base.ink ? undefined : dark ? "#0B0B0D" : "#FFFFFF")
  const pick = isHex(String(look.bubble)) ? look.bubble.toUpperCase() : null
  const styled = bubbleStyled(bubbles(pick, page, dark, softTone, inverse, classic, flat), look.bubbleStyle ?? "none", page, dark, base.ink)
  return {
    ...base, id, surface: glass ? "glass" : "flat", element: look.element && !classic, bgMode: photo ? "photo" : custom ? "colour" : "theme", page,
    stars: (id === "moon" || id === "blackhole") && dark && !photo,
    soft, softTone, inverse,
    bubble: styled.bubble, bubbleFace: styled.face,
    sheet, dim: classic ? "rgba(20,22,26,0.22)" : alpha(page, dark ? 0.7 : 0.78),
    danger: dark ? "#F0827B" : "#B83A33",
    photo,
    classic: classic ? { ...boxes(isHex(String(look.box)) ? look.box.toUpperCase() : null, dark, flat), orbs: look.element && !flat, flat } : null,
  }
}

/** the theme as it is on one surface (a Classic panel): that surface's colours in place of the page's. With a box colour
 *  chosen the page says nothing about the boxes, so there the surface is also what lies "behind" (`page`, `sheet`: the gap
 *  inside a ringed swatch, a switch's knob) and has an opposite of its own */
export function onSurface(t: Theme, s: Tone): Theme {
  const danger = s.dark ? "#F0827B" : "#B83A33"
  const own = t.classic?.own || s.own ? { page: s.bg, sheet: s.bg, inverse: tone(s.ink, s.dark ? "#0B0B0D" : "#FFFFFF"), danger: tagOn(danger, s) } : null
  return { ...t, ...s, danger, ...own }
}
/** is this surface a box in the user's own colour? What is hand-tuned for Classic's white and smoky glass (white and
 *  smoky tag pills, some fixed greys) gives way to colours derived from the surface there */
export const onFill = (c: Classic | null | undefined, on: Pick<Tone, "bg" | "own">) => !!on.own || (!!c?.fill && on.bg === c.panel.bg)

/** what a photo is dimmed with: near-white for light photos, near-black for dark ones */
export const veil = (avg: string) => (luminance(avg) > 0.36 ? "#F8F8F9" : "#08080A")

/** the sheet / menu surface as a Tone */
export const sheetTone = (t: Theme): Tone => t.classic?.panel ?? { ...tone(t.sheet), ink: t.ink, hair: t.hair }

/** a tag's text colour on a surface: quiet grey until the user picked a colour, which is pushed until it reads well */
export function tagOn(c: string | undefined, t: Pick<Tone, "bg" | "sub">): string {
  if (!c) return t.sub
  let out = c
  const up = contrast("#FFFFFF", t.bg) > contrast("#000000", t.bg)
  for (let f = 0; f <= 1.0001 && contrast(out, t.bg) < 4.6; f += 0.05) out = up ? lighten(c, f) : shade(c, f) // a little over 4.5: the screen rounds colours, glass is not quite even
  return out
}

/** a link in a note: blue, a light one on dark surfaces; on a finished note a greyer one */
export function linkOn(t: Pick<Tone, "bg" | "sub" | "dark">, done = false): string {
  const blue = t.dark ? "#7FAAF8" : "#2A68DC"
  return tagOn(done ? mix(blue, t.sub, 0.5) : blue, t)
}

/** a tag chip on a surface: a soft tint of the ink (or of the picked colour) with text that reads well on it; `solid` = a
 *  chosen chip, filled. `fill` is see-through, so it also works over a photo, glass and chat bubbles */
export function chipOn(c: string | undefined, t: Pick<Tone, "bg" | "ink" | "dark">, solid = false): { fill: string; text: string } {
  if (solid) {
    const bg = c ? tagOn(c, { bg: t.bg, sub: t.ink }) : t.ink
    return { fill: bg, text: contrast(t.bg, bg) >= 4.5 ? t.bg : inkOn(bg) }
  }
  let f = c ? (t.dark ? 0.26 : 0.17) : t.dark ? 0.17 : 0.085
  while (!c && f > 0.02 && contrast(t.ink, mix(t.bg, t.ink, f)) < 4.7) f /= 2 // a mid-tone page has no contrast to spare
  const bg = mix(t.bg, c ?? t.ink, f)
  return { fill: alpha(c ?? t.ink, f), text: c ? tagOn(c, { bg, sub: t.ink }) : t.ink }
}

/** to do = amber, doing = blue, done = green */
const STATUS_COLOR = { todo: "#E0962F", doing: "#4A86F7", done: "#35A871" } as const
/** Classic: grey, amber, green */
const STATUS_CLASSIC = { todo: "#858C99", doing: "#B8935A", done: "#6E9A7E" } as const
/** a status on a surface: `moon` stays bright, `word` is pushed until it reads well */
export function statusOn(s: keyof typeof STATUS_COLOR, t: Pick<Tone, "bg" | "sub"> & { classic?: Classic | null }): { moon: string; word: string } {
  const c = (t.classic ? STATUS_CLASSIC : STATUS_COLOR)[s], dark = contrast("#FFFFFF", t.bg) > contrast("#000000", t.bg)
  let moon: string = c
  for (let f = 0; f <= 1 && contrast(moon, t.bg) < 2.6; f += 0.05) moon = dark ? lighten(c, f) : shade(c, f)
  return { moon, word: tagOn(c, t) }
}

/** Classic's status pill: a soft tint (`seen` = how it looks on the surface) and a word that reads well on it */
export function statusPill(s: keyof typeof STATUS_COLOR, t: Tone & { classic?: Classic | null }): { fill: string; seen: string; word: string } {
  const todo = s === "todo", c = todo ? t.ink : statusOn(s, t).moon
  let k = todo ? (t.dark ? 0.12 : 0.07) : t.dark ? 0.28 : 0.2
  while (todo && k > 0.02 && contrast(t.ink, mix(t.bg, c, k)) < 4.7) k /= 2 // a mid-tone box has no contrast to spare
  const seen = mix(t.bg, c, k)
  return { fill: alpha(c, k), seen, word: todo ? (contrast(t.sub, seen) >= 4.5 ? t.sub : t.ink) : statusOn(s, { ...t, bg: seen }).word }
}

/** a choice that is not the chosen one, as a soft box of ink with its word (the sheet with a note's options: the two
 *  other statuses). The quiet grey where it reads well with some to spare (glass is a touch lighter at its top than
 *  `bg` says), else the ink. `fill` null = a mid-tone surface with no contrast to spare: no box there, a thin line */
export function softBox(t: Pick<Tone, "bg" | "ink" | "sub" | "dark">): { fill: string | null; word: string } {
  const k = t.dark ? 0.11 : 0.07, seen = mix(t.bg, t.ink, k)
  if (contrast(t.ink, seen) < 4.8) return { fill: null, word: t.ink }
  return { fill: alpha(t.ink, k), word: contrast(t.sub, seen) >= 5 ? t.sub : t.ink }
}

/** the calendar (Week, Month) on a surface. `num` = a day's number; `faint` = the days of other months and the days to
 *  come (pale, but still 3:1); `mark` = the dot of a plain thought; `tint` = under today (`seen` = how that looks);
 *  `sub` = the quiet grey of times, finished notes and "+N more", one that still reads well on the tint */
export function calendarOn(t: Pick<Tone, "bg" | "ink" | "sub" | "dark">): { num: string; faint: string; mark: string; tint: string; seen: string; sub: string } {
  const k = t.dark ? 0.075 : 0.035, seen = mix(t.bg, t.ink, k)
  let faint = t.sub
  for (let f = 0.7; f > 0.05; f -= 0.02) {
    const c = mix(t.ink, t.bg, f)
    if (contrast(c, t.bg) >= 3.15 && contrast(c, seen) >= 3.05) { faint = c; break }
  }
  // a little over 4.5: the screen rounds colours
  let sub = contrast(t.sub, seen) >= 4.6 ? t.sub : subOn(seen, t.ink)
  for (let f = 0.5; contrast(sub, seen) < 4.6 && f > 0; f -= 0.02) sub = mix(t.ink, t.bg, f)
  return { num: mix(t.ink, t.bg, 0.22), faint, mark: mix(t.ink, t.bg, 0.6), tint: alpha(t.ink, k), seen, sub }
}
