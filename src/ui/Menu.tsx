import { router, usePathname } from "expo-router"
import { Modal, Pressable, Text, View } from "react-native"
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useStore } from "../lib/store"
import { Glass } from "./Glass"
import { useToast } from "./Toast"
import { C, cjk, inter } from "./theme"

const ITEMS = [
  { path: "/", label: "Timeline", zh: "时间线" },
  { path: "/board", label: "Board", zh: "泡泡" },
  { path: "/recap", label: "Recap", zh: "回顾" },
]

/** the header label opens this: the three sections and the account */
export function Menu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const top = useSafeAreaInsets().top
  const path = usePathname()
  const s = useStore()
  const toast = useToast()
  const go = (p: string) => {
    onClose()
    if (p !== path) router.replace(p as any)
  }
  const out = async () => {
    onClose()
    if (!(await s.signOut())) toast("Some notes haven't synced yet. Try again when online.")
  }
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose}>
        <Animated.View entering={FadeIn.duration(120)} style={{ flex: 1, backgroundColor: "rgba(20,22,26,0.10)" }} />
      </Pressable>
      <Animated.View entering={ZoomIn.springify().damping(18).withInitialValues({ transform: [{ scale: 0.9 }] })}
        style={{ position: "absolute", top: top + 62, left: 16, width: 230, transformOrigin: "top left" }}>
        <Glass radius={24} style={{ paddingVertical: 8 }}>
          <Text style={inter(500, 10.5, { letterSpacing: 1.9, color: C.sub, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 4 })}>ORBIT · 念环</Text>
          {ITEMS.map((it) => {
            const on = it.path === path || (it.path === "/" && path === "/index")
            return (
              <Pressable key={it.path} onPress={() => go(it.path)} style={({ pressed }) => ({ paddingHorizontal: 18, paddingVertical: 11, flexDirection: "row", justifyContent: "space-between", opacity: pressed ? 0.5 : 1 })}>
                <Text style={inter(on ? 600 : 400, 15, { color: C.text })}>{it.label}</Text>
                <Text style={cjk(300, 13, { color: C.sub })}>{it.zh}</Text>
              </Pressable>
            )
          })}
          <View style={{ height: 1, backgroundColor: "rgba(28,31,36,0.08)", marginVertical: 6, marginHorizontal: 18 }} />
          {s.mode === "account" ? (
            <>
              <Text numberOfLines={1} style={inter(400, 12, { color: C.sub, paddingHorizontal: 18, paddingVertical: 6 })}>
                {s.email || "Signed in"} · {s.sync === "syncing" ? "syncing…" : s.sync === "offline" ? "offline" : s.sync === "error" ? "sign in again" : "synced"}
              </Text>
              <Pressable onPress={out} style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
                <Text style={inter(400, 14, { color: C.text })}>Sign out</Text>
              </Pressable>
            </>
          ) : s.mode === "demo" ? (
            <Text style={inter(400, 12, { color: C.sub, paddingHorizontal: 18, paddingVertical: 8 })}>Demo data · not saved</Text>
          ) : (
            <Pressable onPress={() => { onClose(); router.push("/login") }} style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
              <Text style={inter(400, 14, { color: C.text })}>Sign in to sync</Text>
              <Text style={inter(300, 11.5, { color: C.sub, marginTop: 2 })}>Notes are on this device only</Text>
            </Pressable>
          )}
        </Glass>
      </Animated.View>
    </Modal>
  )
}
