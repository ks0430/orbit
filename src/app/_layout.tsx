import "../lib/passiveWheel"
import { Inter_200ExtraLight } from "@expo-google-fonts/inter/200ExtraLight"
import { Inter_300Light } from "@expo-google-fonts/inter/300Light"
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular"
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium"
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold"
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold"
import { useFonts } from "expo-font"
import { Redirect, Stack, usePathname } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useEffect } from "react"
import { Platform, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { SafeAreaProvider } from "react-native-safe-area-context"
import { LangProvider } from "../lib/lang"
import { StoreProvider, useStore } from "../lib/store"
import { Background } from "../ui/Background"
import { ToastProvider } from "../ui/Toast"

/** web: Inter + Noto Sans SC from Google Fonts, phone viewport, home-screen app tags */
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
    add("meta", { name: "theme-color", content: "#DFE3E9" })
    const vp = document.querySelector('meta[name="viewport"]')
    vp?.setAttribute("content", "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, interactive-widget=resizes-content")
    // no browser focus ring on tap / click (backdrops, rows, buttons); keyboard focus keeps a subtle one
    const css = document.createElement("style")
    css.textContent = [
      "[role=button]:focus:not(:focus-visible),[role=tab]:focus:not(:focus-visible),[role=checkbox]:focus:not(:focus-visible),[tabindex]:focus:not(:focus-visible){outline:none}",
      // no rubber-band overscroll (Mac Chrome): scrolling near the top / bottom stays steady. Only on the page and the
      // real scrollers: on every element it also hit clipped boxes (an expanded session's overflow:hidden reveal) and
      // stopped the wheel from reaching the list
      "html,body,[data-scroller]{overscroll-behavior:none}",
      // links in notes: a long press opens the note's sheet, not the browser's link preview; a drag selects text
      "[data-scroller] a{-webkit-touch-callout:none;-webkit-user-drag:none}",
      "[role=button]:focus-visible,[role=tab]:focus-visible,[role=checkbox]:focus-visible{outline:2px solid rgba(28,31,36,0.35);outline-offset:2px}",
    ].join("")
    document.head.appendChild(css)
    // the page behind the app: same cool grey gradient, so nothing shows a seam under Safari's floating bars
    document.documentElement.style.backgroundColor = "#C9CFD8"
    document.body.style.background = "linear-gradient(170deg, #DFE3E9 0%, #C9CFD8 55%, #B9C0CA 100%)"
  }, [])
}

// web: each page is its own code chunk, loaded on first visit (that was a blank ~0.3 s on the first switch).
// Fetch them quietly once the app is up so switching pages is instant.
function usePreloadPages() {
  useEffect(() => {
    if (Platform.OS !== "web") return
    const t = setTimeout(() => { import("./board"); import("./recap"); import("./review/[tag]") }, 1200)
    return () => clearTimeout(t)
  }, [])
}

function Gate() {
  usePreloadPages()
  const { mode } = useStore()
  const path = usePathname()
  if (mode === "loading") return <View style={{ flex: 1 }}><Background /></View>
  if (mode === "signed-out" && path !== "/login" && !path.startsWith("/auth")) return <Redirect href="/login" />
  return <Stack screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: "#C9CFD8" } }} />
}

export default function Layout() {
  useWebHead()
  const [loaded] = useFonts(Platform.OS === "web" ? {} : { Inter_200ExtraLight, Inter_300Light, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold })
  if (!loaded && Platform.OS !== "web") return null
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LangProvider>
          <StoreProvider>
            <ToastProvider>
              <StatusBar style="dark" />
              <Gate />
            </ToastProvider>
          </StoreProvider>
        </LangProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
