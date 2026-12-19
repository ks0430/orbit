/** the UI language: provider + useT(). Saved in prefs ("lang"); default = the device / browser language. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { Platform } from "react-native"
import { cjk, inter } from "../ui/theme"
import { detectLang, deviceLocales, htmlLang, STRINGS, type Lang, type Strings } from "./i18n"
import { prefs } from "./prefs"

type Ctx = { lang: Lang; t: Strings; setLang: (l: Lang) => void; font: typeof inter }
const LangCtx = createContext<Ctx>({ lang: "en", t: STRINGS.en, setLang: () => {}, font: inter })

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setL] = useState<Lang>(() => detectLang(deviceLocales()))
  useEffect(() => { prefs.get("lang").then((v) => (v === "en" || v === "zh") && setL(v)) }, [])
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return
    document.documentElement.lang = htmlLang(lang)
    document.title = STRINGS[lang].appName
  }, [lang])
  const setLang = useCallback((l: Lang) => { setL(l); prefs.set("lang", l) }, [])
  // UI labels: Inter for English, the CJK font for Chinese
  const value = useMemo(() => ({ lang, t: STRINGS[lang], setLang, font: lang === "zh" ? cjk : inter }), [lang, setLang])
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>
}

export const useT = () => useContext(LangCtx)

/** the same language with some of its words replaced, for what is inside (the writing box on a day to come says what it
 *  is for). `words` null = as it is */
export function Reworded({ words, children }: { words: Partial<Strings> | null; children: ReactNode }) {
  const c = useContext(LangCtx)
  const value = useMemo(() => (words ? { ...c, t: { ...c.t, ...words } } : c), [c, words])
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>
}
