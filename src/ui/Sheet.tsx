import type { ReactNode } from "react"
import { Modal, Pressable, Text, View } from "react-native"
import Animated, { FadeIn, SlideInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Glass } from "./Glass"
import { C, cjk, inter } from "./theme"

/** a glass sheet from the bottom */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const bottom = useSafeAreaInsets().bottom
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(160)} style={{ flex: 1, backgroundColor: "rgba(20,22,26,0.22)", justifyContent: "flex-end" }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View entering={SlideInDown.springify().damping(20)}>
          <Glass radius={30} blur style={{ marginHorizontal: 10, marginBottom: bottom + 10, padding: 18, maxWidth: 520, alignSelf: "center", width: "95%" }}>
            {children}
          </Glass>
        </Animated.View>
      </Animated.View>
    </Modal>
  )
}

export function SheetAction({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ paddingVertical: 13, paddingHorizontal: 6, opacity: pressed ? 0.5 : 1 })}>
      <Text style={cjk(400, 15, { color: danger ? "#a3333d" : C.text })}>{label}</Text>
    </Pressable>
  )
}

export function SheetTitle({ children }: { children: ReactNode }) {
  return <Text style={inter(500, 10.5, { letterSpacing: 1.9, color: C.sub, marginBottom: 6, marginLeft: 6, textTransform: "uppercase" })}>{children}</Text>
}

export const Divider = () => <View style={{ height: 1, backgroundColor: "rgba(28,31,36,0.08)", marginVertical: 6 }} />
