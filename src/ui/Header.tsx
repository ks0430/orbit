import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Glass } from "./Glass"
import { Icon, type IconName } from "./Icon"
import { useT } from "../lib/lang"
import { Menu } from "./Menu"
import { C, cjk, inter, T } from "./theme"

export function RoundButton({ icon, onPress, label, dark }: { icon: IconName; onPress?: () => void; label: string; dark?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={8} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <Glass dark={dark} radius={19} style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={16} color={dark ? "#fff" : C.text} />
      </Glass>
    </Pressable>
  )
}

/** "Orbit TIMELINE ▾" (opens the menu) and one round button */
export function Header({ section, right, left }: { section?: "timeline" | "board" | "recap"; right?: ReactNode; left?: ReactNode }) {
  const top = useSafeAreaInsets().top
  const { t, lang, font } = useT()
  const zh = lang === "zh"
  const [menu, setMenu] = useState(false)
  return (
    <View style={{ paddingTop: top + 18, paddingHorizontal: 24, flexDirection: "row", justifyContent: "space-between", alignItems: "center", zIndex: 5 }}>
      {left ?? (
        <Pressable onPress={() => setMenu(true)} accessibilityLabel={t.menu} hitSlop={10} style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={cjk(700, 14, { color: C.text, letterSpacing: 0.3 })}>{t.appName}</Text>
          {section && <Text style={font(zh ? 400 : 300, 13, { color: C.sub, letterSpacing: zh ? 1 : 1.8, marginLeft: 7 })}>{t.sections[section]}</Text>}
          <View style={{ marginLeft: 4, marginTop: 1 }}><Icon name="down" size={11} color={C.sub} /></View>
        </Pressable>
      )}
      {right}
      <Menu open={menu} onClose={() => setMenu(false)} />
    </View>
  )
}

export function TitleBlock({ small, big, onPressSmall }: { small: string; big: string; onPressSmall?: () => void }) {
  const zh = useT().lang === "zh"
  return (
    <View style={{ paddingHorizontal: 26, marginTop: 22 }}>
      <Text onPress={onPressSmall} style={zh ? [T.small, cjk(300, 13, { color: C.sub })] : T.small}>{small}</Text>
      <Text style={zh ? [T.big, cjk(300, 42, { letterSpacing: -0.5 })] : T.big} numberOfLines={1} adjustsFontSizeToFit>{big}</Text>
    </View>
  )
}

export function Segmented<K extends string>({ items, value, onChange }: { items: { key: K; label: string; font?: typeof inter }[]; value: K; onChange: (k: K) => void }) {
  const { font } = useT()
  return (
    <Glass radius={20} style={{ flexDirection: "row", padding: 3, alignSelf: "flex-start" }}>
      {items.map((it) => {
        const on = it.key === value
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ paddingVertical: 7, paddingHorizontal: 11, borderRadius: 16, ...(on ? { backgroundColor: "rgba(255,255,255,0.9)", boxShadow: "0px 2px 8px rgba(0,0,0,0.08)" } : {}) }}>
            <Text style={(it.font ?? font)(500, 11, { color: on ? C.text : C.sub })}>{it.label}</Text>
          </Pressable>
        )
      })}
    </Glass>
  )
}
