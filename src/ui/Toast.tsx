import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { Enter } from "./Enter"
import { Glass } from "./Glass"
import { useT } from "../lib/lang"
import { inter } from "./theme"

type Toast = { label: string; undo?: () => void; id: number }
const Ctx = createContext<(label: string, undo?: () => void) => void>(() => {})
export const useToast = () => useContext(Ctx)

/** one dark pill near the bottom; "Undo" for a few seconds after a delete / edit / merge */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<Toast | null>(null)
  const { t: tr, font } = useT()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((label: string, undo?: () => void) => {
    if (timer.current) clearTimeout(timer.current)
    setT({ label, undo, id: Date.now() })
    timer.current = setTimeout(() => setT(null), undo ? 6000 : 2200)
  }, [])
  return (
    <Ctx.Provider value={show}>
      {children}
      {t && (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 104, alignItems: "center", zIndex: 50 }}>
          <Enter key={t.id} dy={14} duration={220}>
            <Glass dark radius={22} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: t.undo ? 6 : 18, height: 44 }}>
              <Text style={font(400, 13.5, { color: "#fff" })}>{t.label}</Text>
              {t.undo && (
                <Pressable onPress={() => { t.undo?.(); setT(null) }} style={{ marginLeft: 12, paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.14)", justifyContent: "center" }}>
                  <Text style={font(600, 13, { color: "#fff" })}>{tr.undo}</Text>
                </Pressable>
              )}
            </Glass>
          </Enter>
        </View>
      )}
    </Ctx.Provider>
  )
}
