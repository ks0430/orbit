import type { ReactNode } from "react"
import { Modal, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Enter } from "./Enter"
import { Glass } from "./Glass"
import { useT } from "../lib/lang"
import { C, cjk, inter } from "./theme"

/** a glass sheet from the bottom */
export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const bottom = useSafeAreaInsets().bottom
  const { t } = useT()
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <Enter duration={180} style={{ flex: 1, backgroundColor: "rgba(20,22,26,0.22)", justifyContent: "flex-end" }}>
        <Pressable style={{ flex: 1, outlineStyle: "none" } as any} onPress={onClose} accessibilityLabel={t.close} />
        <Enter dy={36} duration={240}>
          <Glass radius={30} blur style={{ marginHorizontal: 10, marginBottom: bottom + 10, padding: 18, maxWidth: 520, alignSelf: "center", width: "95%" }}>
            {children}
          </Glass>
        </Enter>
      </Enter>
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
  const { font, lang } = useT()
  return <Text style={font(500, 10.5, { letterSpacing: lang === "zh" ? 0.6 : 1.9, color: C.sub, marginBottom: 6, marginLeft: 6, textTransform: "uppercase" })}>{children}</Text>
}

export const Divider = () => <View style={{ height: 1, backgroundColor: "rgba(28,31,36,0.08)", marginVertical: 6 }} />
