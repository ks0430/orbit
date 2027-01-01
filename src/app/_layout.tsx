import "../lib/passiveWheel"
import { Inter_200ExtraLight } from "@expo-google-fonts/inter/200ExtraLight"
import { Inter_300Light } from "@expo-google-fonts/inter/300Light"
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular"
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium"
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold"
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold"
import { useFonts } from "expo-font"
import { Redirect, Slot, Stack, usePathname } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"
import { Platform, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { SafeAreaProvider } from "react-native-safe-area-context"
import { chatsOn } from "../lib/chatsPref"
import { LangProvider } from "../lib/lang"
import { StoreProvider, useStore } from "../lib/store"
import { Alerts } from "../ui/Alerts"
import { ViewsProvider } from "../lib/viewState"
import { Background } from "../ui/Background"
import { usePhone } from "../ui/compact"
import { DOCUMENT_CSS, ThemeProvider, useTheme } from "../ui/ThemeProvider"
import { ToastProvider } from "../ui/Toast"
import { FileViewer } from "../ui/FileViewer"
import { PdfViewer } from "../ui/PdfViewer"
import { RailBeside } from "../ui/chats/Rail"
import { ViewSheets } from "../ui/ViewSheets"
import { setPageBarDark } from "../ui/modalBar"

/** web: Inter + Noto Sans SC from Google Fonts, home-screen app tags (the viewport and first colours: public/index.html) */
function useWebHead() {
  useEffect(() => {
    if (Platform.OS !== "web") return
    const add = (tag: string, attrs: Record<string, string>) => {
      const el = document.createElement(tag)
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      document.head.appendChild(el)
    }
    add("link", { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" })
    add("link", { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:wght@200;300;400;500;600;700&family=Noto+Sans+SC:wght@300;400;500;600;700&display=swap" })
    add("meta", { name: "apple-mobile-web-app-capable", content: "yes" })
    add("meta", { name: "apple-mobile-web-app-title", content: "Orbit" })
    // no browser focus ring on tap / click (backdrops, rows, buttons); keyboard focus keeps a subtle one
    const css = document.createElement("style")
    css.textContent = [
      "[role=button]:focus:not(:focus-visible),[role=tab]:focus:not(:focus-visible),[role=checkbox]:focus:not(:focus-visible),[role=radio]:focus:not(:focus-visible),[role=switch]:focus:not(:focus-visible),[tabindex]:focus:not(:focus-visible){outline:none}",
      // no rubber-band overscroll (Mac Chrome): scrolling near the top / bottom stays steady. Only on the page and the
      // real scrollers: on every element it also hit clipped boxes (an expanded session's overflow:hidden reveal) and
      // stopped the wheel from reaching the list
      "html,body,[data-scroller]{overscroll-behavior:none}",
      // a drag that starts on a link in a note selects text
      "[data-scroller] a{-webkit-user-drag:none}",
      // a note's quick actions (NoteRow): with a mouse while it is over the note, with the keyboard once they have the focus.
      // They stay for a moment after the mouse has left the note, so a gap or a crooked path on the way to them does no harm
      // (scale 0 = cannot be hit, but unlike visibility it can still take the focus); over another note they go sooner
      "[data-acts]{opacity:0;transform:scale(0);transition:opacity .14s ease .45s,transform 0s .6s}",
      "[data-scroller]:has([data-note]:hover) [data-note]:not(:hover) [data-acts]{transition:opacity .1s ease .12s,transform 0s .22s}",
      "[data-acts]:has(:focus-visible){opacity:1;transform:none;transition:none}",
      // phones, Month: a note's words fade out at the cell's right edge (no "…")
      "[data-fade]{-webkit-mask-image:linear-gradient(to right,#000 72%,transparent);mask-image:linear-gradient(to right,#000 72%,transparent)}",
      // a day's "Mark" (ui/CalendarViews): only under the mouse
      "[data-markhover]{opacity:0;pointer-events:none;transition:opacity .12s ease}",
      "[data-markhover]:focus-visible{opacity:1;pointer-events:auto}",
      "@media (hover:hover) and (pointer:fine){[data-cell]:hover [data-markhover],[data-col]:hover [data-markhover]{opacity:1;pointer-events:auto}[data-cell]:hover [data-markhead]{padding-right:54px}}",
      "@media (hover:hover) and (pointer:fine){[data-note]:hover [data-acts]{opacity:1;transform:none;transition:opacity .14s ease .04s}}",
      // a note being dragged to the left with the mouse
      "[data-dragging],[data-dragging] *{cursor:grabbing!important;user-select:none!important;-webkit-user-select:none!important}",
      "[data-dragging] [data-acts]{opacity:0!important;transition:none!important}",
      // with the long press (lib/trayPref): a press on a time beside a note selects nothing, and a finger selects no text
      // in a note at all (the browser's own "select text" would come up with the options; their Copy copies the note)
      "[data-press] [data-quiet]{user-select:none;-webkit-user-select:none}",
      "@media (pointer:coarse){[data-press] [data-note],[data-press] [data-note] *{user-select:none!important;-webkit-user-select:none!important;-webkit-touch-callout:none}}",
      // a chat's row opens its menu when it is held: the browser selects nothing and brings no menu of its own
      "[data-chatrow],[data-chatrow] *{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}",
      DOCUMENT_CSS,
    ].join("")
    document.head.appendChild(css)
  }, [])
}

// web: each page is its own code chunk, loaded on first visit (that was a blank ~0.3 s on the first switch).
// Fetch them quietly once the app is up so switching pages is instant.
function usePreloadPages() {
  useEffect(() => {
    if (Platform.OS !== "web") return
    const t = setTimeout(() => { import("./board"); import("./recap"); import("./review/[tag]"); import("./appearance"); import("./quests/index"); import("./quests/[book]"); if (chatsOn()) { import("./chats/_layout"); import("./chats/index"); import("./chats/[id]"); import("./chats/tucked") } }, 1200)
    return () => clearTimeout(t)
  }, [])
}

function Gate() {
  usePreloadPages()
  const { mode } = useStore()
  const theme = useTheme()
  const path = usePathname()
  const phone = usePhone(), c = theme.classic
  // phones, Classic with boxes of their own colour: the clock and battery stand on the frosted bar, not on the page
  const top = c?.own && !c.flat && phone && mode !== "signed-out" ? c.panel.dark : theme.dark
  setPageBarDark(top) // what the status bar returns to after a Modal (iOS, ui/modalBar)
  if (mode === "loading") return <View style={{ flex: 1 }}><Background /></View>
  if (mode === "signed-out" && path !== "/login" && !path.startsWith("/auth")) return <Redirect href="/login" />
  return (
    <>
      <StatusBar style={top ? "light" : "dark"} />
      <Alerts />
      <Stack screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: theme.page } }} />
      <RailBeside />{/* web, the Chats look: the side bar beside the other pages */}
      <FileViewer />{/* one viewer for every page: Day, Files, a tag page */}
      <PdfViewer />{/* web: PDFs inside Orbit, over the pictures' viewer when opened from it */}
    </>
  )
}

export default function Layout() {
  useWebHead()
  const path = usePathname()
  const [loaded] = useFonts(Platform.OS === "web" ? {} : { Inter_200ExtraLight, Inter_300Light, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  if (!loaded && Platform.OS !== "web") return null
  // web, /pdf (the Android app's PDF page, src/app/pdf.tsx): only the language, the look (its icons use it) and the safe
  // area. No notes, no sign-in, no account, no demo: none of it is started
  if (Platform.OS === "web" && path === "/pdf") return <SafeAreaProvider><LangProvider><ThemeProvider><Slot /></ThemeProvider></LangProvider></SafeAreaProvider>
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LangProvider>
          <ThemeProvider>
            <StoreProvider>
              <ViewsProvider>
                <ToastProvider>
                  <Gate />
                  <ViewSheets />
                </ToastProvider>
              </ViewsProvider>
            </StoreProvider>
          </ThemeProvider>
        </LangProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
