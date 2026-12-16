import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { usePhone } from "./compact"
import { Glass } from "./Glass"
import { Icon, type IconName } from "./Icon"
import { useT } from "../lib/lang"
import { Menu } from "./Menu"
import { C, cjk, inter, T } from "./theme"

export function RoundButton({ icon, onPress, label, dark }: { icon: IconName; onPress?: () => void; label: string; dark?: boolean }) {
  // phones: the button sits inside the glass top bar, so it is a plain icon (no second glass layer)
  if (usePhone())
    return (
      <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={4}
        style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1, outlineStyle: "none" } as any)}>
        {dark ? (
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }}>
            <Icon name={icon} size={15} color="#fff" />
          </View>
        ) : <Icon name={icon} size={17} color={C.text} />}
      </Pressable>
    )
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={8} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <Glass dark={dark} radius={19} style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={16} color={dark ? "#fff" : C.text} />
      </Glass>
    </Pressable>
  )
}

/**
 * "Orbit TIMELINE ▾" (opens the menu) and one round button.
 * Phones: one slim frosted bar instead (chat-app style): "Orbit ▾" · centre title (tappable) · buttons.
 */
export function Header({ section, right, left, title, onTitle, titleLabel }: {
  section?: "timeline" | "board" | "recap"; right?: ReactNode; left?: ReactNode
  title?: string; onTitle?: () => void; titleLabel?: string
}) {
  const top = useSafeAreaInsets().top
  const { t, lang, font } = useT()
  const zh = lang === "zh"
  const [menu, setMenu] = useState(false)
  if (usePhone())
    return (
      <Glass radius={0} shadow={false} style={{ paddingTop: top, zIndex: 5, boxShadow: "0px 6px 18px rgba(50,60,80,0.08)" }}>
        <View style={{ height: BAR_H, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10 }}>
          {title != null && (
            <View pointerEvents="box-none" style={{ position: "absolute", left: 118, right: 118, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
              <Pressable onPress={onTitle} disabled={!onTitle} accessibilityRole={onTitle ? "button" : undefined} accessibilityLabel={titleLabel} hitSlop={6}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", maxWidth: "100%", paddingHorizontal: 8, paddingVertical: 6, opacity: pressed ? 0.5 : 1 })}>
                <Text numberOfLines={1} style={font(600, 15, { color: C.text, letterSpacing: zh ? 0.5 : 0 })}>{title}</Text>
                {onTitle && <View style={{ marginLeft: 4, marginTop: 1 }}><Icon name="down" size={10} color={C.sub} /></View>}
              </Pressable>
            </View>
          )}
          {left ?? (
            <Pressable onPress={() => setMenu(true)} accessibilityLabel={t.menu} hitSlop={8}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 36, opacity: pressed ? 0.5 : 1 })}>
              <Text style={cjk(700, 14, { color: C.text, letterSpacing: 0.3 })}>{t.appName}</Text>
              <View style={{ marginLeft: 4, marginTop: 1 }}><Icon name="down" size={11} color={C.sub} /></View>
            </Pressable>
          )}
          <View style={{ flexDirection: "row", alignItems: "center" }}>{right}</View>
        </View>
        <Menu open={menu} onClose={() => setMenu(false)} />
      </Glass>
    )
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

/** slim phone bar height (plus the safe area on top) */
export const BAR_H = 46

/** the big page title; on phones it lives in the top bar instead (Header `title`) */
export function TitleBlock({ small, big, onPressSmall }: { small: string; big: string; onPressSmall?: () => void }) {
  const zh = useT().lang === "zh"
  if (usePhone()) return null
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
