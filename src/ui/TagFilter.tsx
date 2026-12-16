/** the global tag filter: the menu from the top bar's filter button, and the slim strip that shows it is on */
import { Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { usePhone } from "./compact"
import { Enter } from "./Enter"
import { Glass } from "./Glass"
import { Icon } from "./Icon"
import { columnLeft } from "./Screen"
import { useTagColor } from "./tagColor"
import { C, cjk } from "./theme"

const NO_RING = Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null

/** "All tags", then every tag with its colour dot and a tick; rows toggle and the menu stays open. Anchored under
 *  the top bar's right side, like the view menu. */
export function TagFilterMenu({ open, onClose, tags, filter, onToggle, onAll }: {
  open: boolean; onClose: () => void; tags: string[]; filter: string[]; onToggle: (tag: string) => void; onAll: () => void
}) {
  const top = useSafeAreaInsets().top
  const phone = usePhone()
  const { width: winW, height: winH } = useWindowDimensions()
  const { t, font } = useT()
  const color = useTagColor()
  const chosen = new Set(filter.map((x) => x.toLowerCase()))
  const y = top + (phone ? 50 : 64)
  const row = { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, height: 42, borderRadius: 14, marginHorizontal: 6 } as const
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, outlineStyle: "none" } as any} onPress={onClose} accessibilityLabel={t.close}>
        <Enter duration={140} style={{ flex: 1, backgroundColor: "rgba(20,22,26,0.10)" }} />
      </Pressable>
      <Enter scale={0.96} dy={-6} duration={200} style={{ position: "absolute", top: y, right: columnLeft(winW) + (phone ? 10 : 18), width: 240, transformOrigin: "top right" }}>
        <Glass radius={22} style={{ paddingVertical: 8, backgroundColor: "rgba(248,249,251,0.98)" }}>
          <Pressable onPress={onAll} accessibilityRole="button" accessibilityState={{ selected: filter.length === 0 }}
            style={({ pressed }) => [row, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={font(filter.length === 0 ? 600 : 400, 14.5, { color: C.text, flex: 1 })}>{t.allTags}</Text>
            {filter.length === 0 && <Icon name="check" size={13} color={C.text} sw={1.7} />}
          </Pressable>
          <View style={{ height: 1, backgroundColor: "rgba(28,31,36,0.08)", marginVertical: 4, marginHorizontal: 16 }} />
          <ScrollView style={{ maxHeight: Math.max(180, winH - y - 150) }} showsVerticalScrollIndicator={false}>
            {tags.map((tag) => {
              const on = chosen.has(tag.toLowerCase())
              return (
                <Pressable key={tag} onPress={() => onToggle(tag)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={tag}
                  style={({ pressed }) => [row, on && { backgroundColor: "rgba(28,31,36,0.05)" }, { opacity: pressed ? 0.5 : 1, marginBottom: 2 }, NO_RING]}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color(tag), marginRight: 12 }} />
                  <Text numberOfLines={1} style={cjk(on ? 500 : 400, 14.5, { color: C.text, flex: 1 })}>{tag}</Text>
                  {on && <Icon name="check" size={13} color={C.text} sw={1.7} />}
                </Pressable>
              )
            })}
          </ScrollView>
          <Text style={font(400, 11.5, { color: C.sub, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, lineHeight: 16 })}>{t.filterFoot}</Text>
        </Glass>
      </Enter>
    </Modal>
  )
}

/** while a filter is on: one chip per chosen tag (dot + name) and × to clear. Phones: a slim strip under the top bar */
export function FilterStrip({ filter, onClear, onOpen }: { filter: string[]; onClear: () => void; onOpen: () => void }) {
  const phone = usePhone()
  const { t } = useT()
  const color = useTagColor()
  if (!filter.length) return null
  return (
    <Enter duration={180} dy={-4} layer={false}
      style={[{ flexDirection: "row", alignItems: "center" }, phone
        ? { paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "rgba(246,247,249,0.82)", boxShadow: "0px 6px 14px rgba(50,60,80,0.05)", zIndex: 4 }
        : { paddingHorizontal: 22, marginTop: 12 }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 7, alignItems: "center" }}>
        {filter.map((tag) => (
          <Pressable key={tag} onPress={onOpen} accessibilityLabel={t.filterTags}
            style={[{ flexDirection: "row", alignItems: "center", height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: "#fff", boxShadow: "0px 2px 8px rgba(0,0,0,0.06)" }, NO_RING]}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color(tag), marginRight: 7 }} />
            <Text style={cjk(500, 12.5, { color: C.text })}>{tag}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable onPress={onClear} accessibilityLabel={t.clearFilter} hitSlop={8}
        style={[{ width: 32, height: 28, alignItems: "center", justifyContent: "center", marginLeft: 4 }, NO_RING]}>
        <Icon name="close" size={12} color={C.sub} sw={1.7} />
      </Pressable>
    </Enter>
  )
}
