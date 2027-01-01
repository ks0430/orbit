/** select mode's bar in place of the writing box */
import { Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { useDims } from "./compact"
import { Panel } from "./Glass"
import { useTheme } from "./ThemeProvider"
import { cjk, EDGE, NO_RING } from "./theme"

/** Classic's select bar: "3 selected" · Cancel · Delete */
export function SelectBar({ count, onCancel, onDelete }: { count: number; onCancel: () => void; onDelete: () => void }) {
  const bottom = useSafeAreaInsets().bottom
  const { phone } = useDims()
  const { t, font } = useT()
  const { panel } = useTheme().classic!
  const can = count > 0, H = phone ? 38 : 44
  return (
    <View style={{ paddingHorizontal: phone ? 14 : 18, paddingTop: phone ? 6 : 8, paddingBottom: phone ? bottom + 8 : Math.max(bottom, 10) + 16 }}>
      <Panel radius={phone ? 24 : 29} style={{ height: phone ? 48 : 58, flexDirection: "row", alignItems: "center", paddingLeft: 22, paddingRight: phone ? 5 : 7 }}>
        <Text numberOfLines={1} style={font(500, 14, { color: can ? panel.ink : panel.sub, flex: 1 })}>{can ? t.selected(count) : t.selectThoughts}</Text>
        <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel={t.cancelSelection} hitSlop={8} style={({ pressed }) => [{ paddingHorizontal: 14, height: H, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(500, 14, { color: panel.sub })}>{t.cancel}</Text>
        </Pressable>
        <Pressable onPress={() => can && onDelete()} accessibilityRole="button" accessibilityLabel={t.deleteN(count)} accessibilityState={{ disabled: !can }} hitSlop={6}
          style={({ pressed }) => [{ height: H, paddingHorizontal: 20, borderRadius: H / 2, backgroundColor: panel.ink, justifyContent: "center", opacity: can ? 1 : 0.3, transform: [{ scale: pressed && can ? 0.95 : 1 }] }, NO_RING]}>
          <Text style={font(600, 14, { color: panel.bg })}>{t.delete}</Text>
        </Pressable>
      </Panel>
    </View>
  )
}

/** select mode: one big button in place of the composer (Cancel is at the top) */
export function DeleteBar({ count, onDelete }: { count: number; onDelete: () => void }) {
  const bottom = useSafeAreaInsets().bottom
  const { phone, short } = useDims()
  const { t } = useT()
  const { inverse: inv } = useTheme()
  const can = count > 0
  return (
    <View style={{ paddingHorizontal: EDGE, paddingTop: 10, paddingBottom: Math.max(bottom, short ? 14 : 26) }}>
      <Pressable onPress={() => can && onDelete()} accessibilityRole="button" accessibilityLabel={t.deleteN(count)} accessibilityState={{ disabled: !can }}
        style={({ pressed }) => [{ height: 52, borderRadius: 26, backgroundColor: inv.bg, alignItems: "center", justifyContent: "center", opacity: can ? (pressed ? 0.8 : 1) : 0.3, width: phone ? "100%" : 320, alignSelf: "center" }, NO_RING]}>
        <Text style={cjk(500, 15.5, { color: inv.ink })}>{can ? t.deleteN(count) : t.delete}</Text>
      </Pressable>
    </View>
  )
}
