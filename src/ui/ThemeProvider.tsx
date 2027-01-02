/** the look of the app: the saved choice (pref "look", per device) → theme tokens for every screen */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Platform, StyleSheet, View } from "react-native"
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { loadPhoto } from "../lib/photo"
import { prefs } from "../lib/prefs"
import { CARET, DEFAULT_LOOK, onSurface, parseLook, resolveTheme, type Look, type Theme, type Tone } from "../lib/themes"
import { crossfade } from "./crossfade"
import { WORDS_FONT } from "./theme"

type Ctx = {
  theme: Theme
  look: Look
  /** change the look; `calm` = cross-fade to it (a new theme), otherwise at once (a slider being dragged) */
  setLook: (patch: Partial<Look>, calm?: boolean) => void
  /** web: the background photo's URL once it is read */
  photoUrl: string | null
  /** after a new photo was saved */
  reloadPhoto: () => Promise<void>
}
const C = createContext<Ctx | null>(null)
export const useLook = () => useContext(C)!
export const useTheme = () => useContext(C)!.theme

/** what is drawn inside takes the colours of the panel it stands on (Classic's white and smoky glass), not the page's */
export function OnTone({ tone, children }: { tone: Tone; children: ReactNode }) {
  const c = useContext(C)!
  const value = useMemo(() => ({ ...c, theme: onSurface(c.theme, tone) }), [c, tone])
  return <C.Provider value={value}>{children}</C.Provider>
}
/** what is drawn inside is in this theme again (a sheet opened from something on a panel is the page's) */
export function InTheme({ theme, children }: { theme: Theme; children: ReactNode }) {
  const c = useContext(C)!
  const value = useMemo(() => ({ ...c, theme }), [c, theme])
  return <C.Provider value={value}>{children}</C.Provider>
}
/** for a page (never inside a Panel) that puts its own words on Classic's boxes, or draws a box itself: with a box
 *  colour chosen, the theme as it is on the boxes; otherwise the page's, as ever (the boxes follow the page then) */
export function useOnBox(): Theme {
  const t = useTheme()
  return useMemo(() => (t.classic?.own ? onSurface(t, t.classic.panel) : t), [t])
}

const web = Platform.OS === "web" && typeof document !== "undefined"
/** the web can read the saved look at once (AsyncStorage is localStorage there): right from the first frame */
const saved = (): Look | null => {
  if (!web) return null
  try { return parseLook(localStorage.getItem("orbit.look")) } catch { return DEFAULT_LOOK }
}

/** everything outside React's tree: the page behind the app, Safari's bars, scrollbars, selection, focus rings */
function paintDocument(t: Theme) {
  const h = document.documentElement
  h.style.setProperty("--page", t.page)
  h.style.setProperty("--ink", t.ink)
  h.style.setProperty("--ring", t.ring)
  h.style.setProperty("--words", WORDS_FONT[t.classic ? "classic" : "plain"])
  h.style.colorScheme = t.dark ? "dark" : "light"
  document.body.style.background = t.page
  let m = document.querySelector('meta[name="theme-color"]')
  if (!m) { m = document.createElement("meta"); m.setAttribute("name", "theme-color"); document.head.appendChild(m) }
  m.setAttribute("content", t.page)
  try { localStorage.setItem("orbit.page", `${t.page} ${t.dark ? "dark" : "light"}`) } catch {}
}

export const DOCUMENT_CSS = [
  "html,body{background:var(--page)}",
  "::selection{background:rgba(62,107,255,.24)}",
  `input,textarea{caret-color:${CARET}}`,
  "*{scrollbar-color:var(--ring) transparent}",
  "[role=button]:focus-visible,[role=tab]:focus-visible,[role=checkbox]:focus-visible,[role=radio]:focus-visible,[role=switch]:focus-visible{outline:2px solid var(--ring);outline-offset:3px}",
  "::view-transition-old(root),::view-transition-new(root){animation-duration:.45s;animation-timing-function:ease}",
].join("")

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [look, setL] = useState<Look | null>(saved)
  useEffect(() => { if (!web) prefs.get("look").then((v) => setL(parseLook(v)), () => setL(DEFAULT_LOOK)) }, [])
  const cur = look ?? DEFAULT_LOOK
  const ref = useRef(cur)
  ref.current = cur
  const theme = useMemo(() => resolveTheme(cur), [cur])
  useLayoutEffect(() => { if (web && look) paintDocument(theme) }, [theme]) // eslint-disable-line react-hooks/exhaustive-deps

  const [photoUrl, setUrl] = useState<string | null>(null)
  const reloadPhoto = useCallback(async () => {
    const u = await loadPhoto()
    setUrl((old) => { if (old) setTimeout(() => URL.revokeObjectURL(old), 1000); return u })
  }, [])
  const wantsPhoto = cur.bg === "photo"
  useEffect(() => { if (wantsPhoto && !photoUrl) reloadPhoto() }, [wantsPhoto]) // eslint-disable-line react-hooks/exhaustive-deps

  // native: the new page colour rises over the screen, the look changes underneath, and it clears again
  const dip = useSharedValue(0)
  const [dipTo, setDipTo] = useState<string | null>(null)
  const next = useRef<Look | null>(null)
  const land = useCallback(() => {
    if (next.current) setL(next.current)
    next.current = null
    dip.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.quad) }, (done) => { if (done) runOnJS(setDipTo)(null) })
  }, [dip])
  const st = useAnimatedStyle(() => ({ opacity: dip.value }))

  const setLook = useCallback((patch: Partial<Look>, calm = false) => {
    const l = { ...(next.current ?? ref.current), ...patch }
    ref.current = l
    prefs.set("look", JSON.stringify(l))
    if (!calm) return setL(l)
    if (crossfade) return crossfade(() => setL(l))
    next.current = l
    setDipTo(resolveTheme(l).page)
    dip.value = withTiming(1, { duration: 160, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(land)() })
  }, [dip, land])

  const value = useMemo(() => ({ theme, look: cur, setLook, photoUrl, reloadPhoto }), [theme, cur, setLook, photoUrl, reloadPhoto])
  if (!look) return null // native, for the moment it takes to read the saved look: the splash colour, never a wrong theme
  return (
    <C.Provider value={value}>
      {children}
      {dipTo && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 100 }, st]}><View style={{ flex: 1, backgroundColor: dipTo }} /></Animated.View>}
    </C.Provider>
  )
}
