import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { alpha } from "../lib/themes"
import { Enter } from "./Enter"
import { Glass } from "./Glass"
import { TRAY_GAP, TRAY_H, useTrayUp } from "./NoteTray"
import { useTheme } from "./ThemeProvider"
import { NO_RING } from "./theme"

/** `word` = on the button instead of "Undo" */
type Toast = { label: string; undo?: () => void; word?: string; id: number }
const Ctx = createContext<(label: string, undo?: () => void, word?: string) => void>(() => {})
export const useToast = () => useContext(Ctx)

/** one flat pill in the inverse colour near the bottom (Classic: smoky glass, or what stands out from the boxes the user
 *  chose); "Undo" for a few seconds after a delete / edit / merge.
 *  While a note's options are open (ui/NoteTray) it stands above that strip */
// what is shown is kept out here, so a toast lives on when the app's frame is built anew (signing out on the web does
// that: "Account deleted" is shown as the sign-in page comes up)
let live: Toast | null = null
let liveTimer: ReturnType<typeof setTimeout> | null = null
const subs = new Set<(t: Toast | null) => void>()
const publish = (t: Toast | null) => { live = t; subs.forEach((f) => f(t)) }

/** what is shown now. The page has one; a Modal stands over that, so one that gives toasts of its own has another */
export function ToastView() {
  const [t, setLocal] = useState<Toast | null>(() => live)
  useEffect(() => { subs.add(setLocal); setLocal(live); return () => { subs.delete(setLocal) } }, [])
  const setT = publish
  const { t: tr, font } = useT()
  const { inverse: inv, page, classic } = useTheme()
  const bottom = useSafeAreaInsets().bottom
  const lift = useTrayUp() ? TRAY_H + TRAY_GAP : 0 // a note's options are open: the toast stands above the strip, not on it
  if (!t) return null
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: bottom + 92 + lift, alignItems: "center", zIndex: 50 }}>
      <Enter key={t.id} dy={14} duration={220}>
        {classic ? (
          <Glass dark={classic.smoke.dark} radius={22} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: t.undo ? 6 : 18, height: 44 }}>
            <Text style={font(400, 13.5, { color: classic.smoke.ink })}>{t.label}</Text>
            {t.undo && (
              <Pressable onPress={() => { setT(null); t.undo?.() }} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [{ marginLeft: 12, paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: alpha(classic.smoke.ink, 0.14), justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Text style={font(600, 13, { color: classic.smoke.ink })}>{t.word ?? tr.undo}</Text>
              </Pressable>
            )}
          </Glass>
        ) : <View style={{ flexDirection: "row", alignItems: "center", height: 44, borderRadius: 22, paddingLeft: 20, paddingRight: t.undo ? 8 : 20, backgroundColor: inv.bg, boxShadow: `0px 0px 0px 3px ${page}` }}>
          <Text style={font(400, 14, { color: inv.ink })}>{t.label}</Text>
          {t.undo && (
            <Pressable onPress={() => { setT(null); t.undo?.() }} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [{ marginLeft: 8, paddingHorizontal: 12, height: 44, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text style={font(600, 14, { color: inv.ink })}>{t.word ?? tr.undo}</Text>
            </Pressable>
          )}
        </View>}
      </Enter>
    </View>
  )
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const show = useCallback((label: string, undo?: () => void, word?: string) => {
    if (liveTimer) clearTimeout(liveTimer)
    publish({ label, undo, word, id: Date.now() })
    liveTimer = setTimeout(() => publish(null), word ? 3200 : undo ? 6000 : 2200) // after an undo: short, it stands over the note that came back
  }, [])
  return (
    <Ctx.Provider value={show}>
      {children}
      <ToastView />
    </Ctx.Provider>
  )
}
