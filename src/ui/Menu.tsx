import { router, usePathname } from "expo-router"
import type { ReactNode } from "react"
import { Modal, Pressable, Text, useWindowDimensions, View } from "react-native"
import { columnLeft } from "./Screen"
import { Enter } from "./Enter"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { useStore } from "../lib/store"
import { usePhone } from "./compact"
import { Segmented } from "./Header"
import { Glass } from "./Glass"
import { Icon, type IconName } from "./Icon"
import { useToast } from "./Toast"
import { C, cjk, inter } from "./theme"

const ITEMS = [
  { path: "/", key: "timeline" },
  { path: "/board", key: "board" },
  { path: "/recap", key: "recap" },
] as const

/** the header label opens this: the three sections and the account. `extra` goes on top (the web day row's date
 *  menu: Today and Day / Week / Month); `y` = its top under the bar */
export function Menu({ open, onClose, extra, y }: { open: boolean; onClose: () => void; extra?: ReactNode; y?: number }) {
  const top = useSafeAreaInsets().top
  const phone = usePhone()
  const winW = useWindowDimensions().width
  const path = usePathname()
  const s = useStore()
  const toast = useToast()
  const { t, lang, setLang, font } = useT()
  const go = (p: string) => {
    onClose()
    if (p !== path) router.replace(p as any)
  }
  const out = async () => {
    onClose()
    if (!(await s.signOut())) toast(t.signOutBlocked)
  }
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, outlineStyle: "none" } as any} onPress={onClose}>
        <Enter duration={140} style={{ flex: 1, backgroundColor: "rgba(20,22,26,0.10)" }} />
      </Pressable>
      <Enter scale={0.96} dy={-6} duration={200}
        style={{ position: "absolute", top: top + (y ?? (phone ? 50 : 62)), left: phone ? 10 : columnLeft(winW) + 16, width: 230, transformOrigin: "top left" }}>
        <Glass radius={24} style={{ paddingVertical: 8 }}>
          {extra != null && <>{extra}<View style={{ height: 1, backgroundColor: "rgba(28,31,36,0.08)", marginVertical: 6, marginHorizontal: 18 }} /></>}
          <Text style={font(500, 10.5, { letterSpacing: lang === "zh" ? 1 : 1.9, color: C.sub, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 4 })}>{t.brand}</Text>
          {ITEMS.map((it) => {
            const on = it.path === path || (it.path === "/" && path === "/index")
            return (
              <Pressable key={it.path} onPress={() => go(it.path)} accessibilityRole="button" style={({ pressed }) => ({ paddingHorizontal: 18, paddingVertical: 11, opacity: pressed ? 0.5 : 1 })}>
                <Text style={font(on ? 600 : 400, 15, { color: C.text })}>{t.menuItems[it.key]}</Text>
              </Pressable>
            )
          })}
          <View style={{ paddingHorizontal: 15, paddingTop: 6, paddingBottom: 4 }}>
            <Segmented value={lang} onChange={setLang} items={[{ key: "en", label: "English", font: inter }, { key: "zh", label: "中文", font: cjk }]} />
          </View>
          <View style={{ height: 1, backgroundColor: "rgba(28,31,36,0.08)", marginVertical: 6, marginHorizontal: 18 }} />
          {s.mode === "account" ? (
            <>
              <Text numberOfLines={1} style={font(400, 12, { color: C.sub, paddingHorizontal: 18, paddingVertical: 6 })}>
                {s.email || t.signedIn} · {s.sync === "syncing" ? t.sync.syncing : s.sync === "offline" ? t.sync.offline : s.sync === "error" ? t.sync.error : t.sync.synced}
              </Text>
              <Pressable onPress={out} style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
                <Text style={font(400, 14, { color: C.text })}>{t.signOut}</Text>
              </Pressable>
            </>
          ) : s.mode === "demo" ? (
            <Text style={font(400, 12, { color: C.sub, paddingHorizontal: 18, paddingVertical: 8 })}>{t.demo}</Text>
          ) : (
            <Pressable onPress={() => { onClose(); router.push("/login") }} style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
              <Text style={font(400, 14, { color: C.text })}>{t.signInToSync}</Text>
              <Text style={font(300, 11.5, { color: C.sub, marginTop: 2 })}>{t.localOnly}</Text>
            </Pressable>
          )}
        </Glass>
      </Enter>
    </Modal>
  )
}

export type PickItem = { key: string; label: string; icon: IconName; on: boolean }

/** small glass popover under the phone top bar's right side: a few choices (List / Sessions / Chat · Week / Month) */
export function PickMenu({ open, onClose, groups, onPick }: { open: boolean; onClose: () => void; groups: PickItem[][]; onPick: (key: string) => void }) {
  const top = useSafeAreaInsets().top
  const winW = useWindowDimensions().width
  const { font } = useT()
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, outlineStyle: "none" } as any} onPress={onClose}>
        <Enter duration={140} style={{ flex: 1, backgroundColor: "rgba(20,22,26,0.10)" }} />
      </Pressable>
      <Enter scale={0.96} dy={-6} duration={200} style={{ position: "absolute", top: top + 50, right: columnLeft(winW) + 10, width: 176, transformOrigin: "top right" }}>
        <Glass radius={20} style={{ paddingVertical: 6, backgroundColor: "rgba(246,247,250,0.92)" }}>
          {groups.map((g, gi) => (
            <View key={gi} style={gi ? { borderTopWidth: 1, borderTopColor: "rgba(28,31,36,0.08)", marginTop: 4, paddingTop: 4 } : undefined}>
              {g.map((it) => (
                <Pressable key={it.key} onPress={() => { onClose(); onPick(it.key) }} accessibilityRole="button" accessibilityState={{ selected: it.on }}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, height: 42, opacity: pressed ? 0.5 : 1 })}>
                  <Icon name={it.icon} size={15} color={it.on ? C.text : C.sub} />
                  <Text style={font(it.on ? 600 : 400, 14.5, { color: C.text, marginLeft: 12, flex: 1 })}>{it.label}</Text>
                  {it.on && <Icon name="check" size={13} color={C.text} sw={1.7} />}
                </Pressable>
              ))}
            </View>
          ))}
        </Glass>
      </Enter>
    </Modal>
  )
}
