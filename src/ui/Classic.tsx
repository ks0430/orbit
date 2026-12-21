/** Classic: the parts of the app's first look that every page uses (round glass buttons, the pill switch, thin dates, the
 *  frosted phone bar). Header.tsx hands over to these; the day views are in ClassicViews.tsx */
import { useState, type ReactNode } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { useStore } from "../lib/store"
import { Arrows } from "./Arrows"
import { usePhone } from "./compact"
import { Glass, Panel } from "./Glass"
import type { BarProps, HeroProps, TitleProps } from "./Header"
import { Icon, type IconName } from "./Icon"
import { Menu } from "./Menu"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"

/** height of the phone bar, without the safe area */
export const CLASSIC_BAR = 46

/** what the phone bar's words and icons stand on. Classic's bar is a frosted panel; Classic Grey's is the page itself, so
 *  once the boxes have a colour of their own (they no longer follow the page) its words take the page's colours */
export function useBarTone() {
  const t = useTheme(), c = t.classic
  return !c || (c.flat && c.own) ? t : c.panel
}

/** wide: a round glass button; phones: a plain icon, it stands in the glass bar. `on` = dark (a filter is active) */
export function RoundButton({ icon, onPress, label, on, badge, off }: { icon: IconName; onPress?: () => void; label: string; on?: boolean; badge?: number; off?: boolean }) {
  const t = useTheme()
  const panel = t.classic!.panel, bar = useBarTone()
  if (usePhone()) return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [{ width: 36, height: 40, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      {on ? <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: bar.ink, alignItems: "center", justifyContent: "center" }}><Icon name={icon} size={15} color={bar.bg} /></View>
        : <Icon name={icon} size={17} color={bar.ink} />}
    </Pressable>
  )
  return (
    <Pressable onPress={onPress} disabled={off} aria-disabled={off} accessibilityRole="button" accessibilityLabel={label} hitSlop={5} style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.92 : 1 }] }, NO_RING]}>
      <Glass dark={!!on !== panel.dark} radius={19} style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
        <View style={{ opacity: off ? 0.28 : 1 }}><Icon name={icon} size={16} color={on ? panel.bg : panel.ink} /></View>
      </Glass>
      {!!badge && (
        <View pointerEvents="none" style={{ position: "absolute", top: -3, right: -3, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", boxShadow: "0px 2px 6px rgba(0,0,0,0.15)" }}>
          <Text style={inter(600, 10, { color: "#1C1F24" })}>{badge}</Text>
        </View>
      )}
    </Pressable>
  )
}

/** the pill switch; `value` null = none chosen, `large` = the top row's size. `roomy` = the span switch (Day · Week ·
 *  Month): a little bigger, and with `full` as wide as the page, in equal parts. `hook`: data-<hook>="<key>" on each */
export function Segmented<K extends string>({ items, value, onChange, large, roomy, full, hook, label }: {
  items: { key: K; label: string }[]; value: K | null; onChange: (k: K) => void; large?: boolean; roomy?: boolean; full?: boolean; hook?: string; label?: string
}) {
  const { font } = useT()
  const { panel, flat } = useTheme().classic!
  const chosen = flat ? { backgroundColor: panel.code } : { backgroundColor: panel.dark ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.9)", boxShadow: "0px 2px 8px rgba(0,0,0,0.08)" }
  const h = roomy ? (full ? 30 : 32) : undefined
  return (
    <Glass dark={panel.dark} radius={roomy ? h! / 2 + 3 : 20} style={{ flexDirection: "row", padding: 3, alignSelf: full ? "stretch" : large || roomy ? "center" : "flex-start" }}>
      <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: "row", flex: full ? 1 : undefined }}>
        {items.map((it) => {
          const on = it.key === value
          return (
            <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="tab" aria-selected={on} hitSlop={{ top: 6, bottom: 6 }} {...(hook ? ({ dataSet: { [hook]: it.key } } as object) : null)}
              style={[roomy ? { height: h, flex: full ? 1 : undefined, paddingHorizontal: full ? 0 : 16, borderRadius: h! / 2, alignItems: "center", justifyContent: "center" } : { paddingVertical: 7, paddingHorizontal: large ? 13 : 11, borderRadius: 16 }, on ? chosen : null, NO_RING]}>
              <Text style={font(500, roomy ? 13 : large ? 12 : 11, { color: on ? panel.ink : panel.sub })}>{it.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </Glass>
  )
}

const Warn = () => <View style={{ width: 5, height: 5, borderRadius: 3, marginLeft: 5, alignSelf: "center", backgroundColor: useTheme().danger }} />

/** wide: a thin "16 Dec" and a small grey "Today · Wed ⌄" */
export function ClassicTitle({ big, small, onPress, label }: TitleProps) {
  const zh = useT().lang === "zh"
  const t = useTheme()
  const s = useStore()
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : "header"} accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "baseline", flexShrink: 1, minWidth: 0, opacity: pressed ? 0.55 : 1 }, NO_RING]}>
      <Text numberOfLines={1} style={zh ? cjk(300, 21, { color: t.ink }) : inter(300, 22, { color: t.ink, letterSpacing: -0.2 })}>{big}</Text>
      {small ? <Text numberOfLines={1} style={(zh ? cjk : inter)(400, 13, { color: t.sub, marginLeft: 9, flexShrink: 1 })}>{small}</Text> : null}
      {onPress && <View style={{ marginLeft: 4, alignSelf: "center", marginTop: 3 }}><Icon name="down" size={12} sw={2} color={t.sub} /></View>}
      {onPress && s.sync === "error" && <Warn />}
    </Pressable>
  )
}

/** the phone bar's ground: frosted; Classic Grey's is the page itself, so there is no band */
export function Strip({ flat, top, children }: { flat: boolean; top: number; children: ReactNode }) {
  if (flat) return <View style={{ paddingTop: top, zIndex: 5 }}>{children}</View>
  return <Panel radius={0} shadow={false} style={{ paddingTop: top, zIndex: 5, boxShadow: "0px 6px 18px rgba(50,60,80,0.08)" }}>{children}</Panel>
}

/** phones: one slim frosted bar, "Orbit ⌄" · ‹ Today › · icons */
export function ClassicBar({ label, back, title, onTitle, titleLabel, steps, right, plain, icons = 3 }: BarProps) {
  const top = useSafeAreaInsets().top
  const { t, lang, font } = useT()
  const { flat } = useTheme().classic!, panel = useBarTone()
  const s = useStore()
  const [menu, setMenu] = useState(false)
  const [labelW, setLabelW] = useState(0) // a saved view's name can be long: the centre title keeps clear of it
  const winW = useWindowDimensions().width
  // small phones (iPhone SE): the space between the title and the icons is too small for roomy arrows
  const narrow = winW - Math.max(84, 10 + labelW + 6) - Math.max(84, 10 + 36 * icons) < 160
  const word = (
    <Pressable onPress={onTitle} disabled={!onTitle} accessibilityRole={onTitle ? "button" : undefined} accessibilityLabel={titleLabel}
      style={({ pressed }) => [{ maxWidth: "100%", height: 44, flexShrink: 1, minWidth: 0, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text numberOfLines={1} style={font(600, 15, { color: panel.ink, letterSpacing: lang === "zh" ? 0.5 : 0 })}>{title}</Text>
    </Pressable>
  )
  return (
    <>
      <Strip flat={flat} top={top}>
        <View style={{ height: CLASSIC_BAR, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10 }}>
          {!!title && (
            <View pointerEvents="box-none" style={{ position: "absolute", left: Math.max(84, 10 + labelW + 6), right: Math.max(84, 10 + 36 * icons), top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
              {steps ? <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "center", maxWidth: "100%" }}><Arrows steps={steps} size={15} box={{ h: 44 }} pad={narrow ? [3, 3] : [10, 10]} color={panel.sub}>{word}</Arrows></View> : word}
            </View>
          )}
          {plain ?? (back ? (
            <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={t.back} hitSlop={8} style={({ pressed }) => [{ width: 36, height: 40, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Icon name="back" size={19} color={panel.ink} />
            </Pressable>
          ) : (
            <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel={t.menu} hitSlop={8} onLayout={(e) => setLabelW(Math.ceil(e.nativeEvent.layout.width))}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 40, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text numberOfLines={1} style={cjk(700, 14, { color: panel.ink, letterSpacing: 0.3, maxWidth: Math.round(winW * 0.34) })}>{label ?? t.appName}</Text>
              <View style={{ marginLeft: 4, marginTop: 1 }}><Icon name="down" size={13} sw={2} color={panel.sub} /></View>
              {s.sync === "error" && <Warn />}
            </Pressable>
          ))}
          <View style={{ flexDirection: "row", alignItems: "center" }}>{right}</View>
        </View>
      </Strip>
      <Menu open={menu} onClose={() => setMenu(false)} />
    </>
  )
}

/** phones, the pages besides the Timeline: a thin title (and a big thin number) */
export function ClassicHero({ title, sub, number, unit, color }: HeroProps) {
  const zh = useT().lang === "zh"
  const t = useTheme()
  const font = zh || /[⺀-￿]/.test(title) ? cjk : inter
  return (
    <View style={{ paddingTop: 18, paddingBottom: 14 }}>
      {sub ? <Text numberOfLines={1} style={(zh ? cjk : inter)(zh ? 400 : 300, 13, { color: t.sub, lineHeight: 18 })}>{sub}</Text> : null}
      <Text numberOfLines={1} accessibilityRole="header" style={font(font === cjk ? 300 : 200, 34, { color: color ?? t.ink, letterSpacing: font === cjk ? -0.3 : -1, lineHeight: 42 })}>{title}</Text>
      {number != null && (
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 4 }}>
          <Text style={inter(200, 46, { color: t.ink, letterSpacing: -1.5, lineHeight: 50 })}>{number}</Text>
          <Text style={(zh ? cjk : inter)(400, 13, { color: t.sub })}>{unit}</Text>
        </View>
      )}
    </View>
  )
}
