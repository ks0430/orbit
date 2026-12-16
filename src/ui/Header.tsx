import { router } from "expo-router"
import { useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { ELEMENTS, mix } from "../lib/themes"
import { useStore } from "../lib/store"
import { useDims, usePhone } from "./compact"
import { HeroElement } from "./Element"
import { Icon, type IconName } from "./Icon"
import { Menu, PAGES } from "./Menu"
import { tip } from "./NoteTray"
import { useTheme } from "./ThemeProvider"
import { cjk, EDGE, inter, NO_RING } from "./theme"

/** a plain icon with a comfortable tap area; `on` = a small ink dot (a filter is active), or the count when given */
export function IconButton({ icon, onPress, label, on, badge, size = 18 }: { icon: IconName; onPress?: () => void; label: string; on?: boolean; badge?: number; size?: number }) {
  const t = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [{ width: 35, height: 40, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
      <Icon name={icon} size={size} />
      {badge ? <Text style={[inter(600, 10.5, { color: t.ink }), { position: "absolute", right: 1, top: 4 }]}>{badge}</Text>
        : on ? <View style={{ position: "absolute", right: 5, top: 9, width: 6, height: 6, borderRadius: 3, backgroundColor: t.ink }} /> : null}
    </Pressable>
  )
}

export type Steps = { back: () => void; next: () => void; /** nothing after today */ last: boolean; labels: [string, string] }
/** ‹ and › beside a date: thin, no circle. `box` = the touch target of each, with the arrow placed inside it by `pad` (the
 *  space outside the two, and half the space between them); in a narrow bar they give way down to 28px */
function Arrows({ steps, size, box, color, children, pad, sw = 1.7 }: { steps: Steps; size: number; box: { h: number }; color: string; children?: ReactNode; pad: [number, number]; sw?: number }) {
  const t = useTheme()
  const off = mix(t.ink, t.bg, 0.77)
  const one = (next: boolean) => {
    const no = next && steps.last
    return (
      <Pressable onPress={next ? steps.next : steps.back} disabled={no} accessibilityRole="button" accessibilityLabel={steps.labels[next ? 1 : 0]} aria-disabled={no} {...tip(steps.labels[next ? 1 : 0])}
        style={({ pressed }) => [{ width: size + pad[0] + pad[1], minWidth: 28, flexShrink: 1, height: box.h, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.45 : 1 }, pad[0] !== pad[1] && { alignItems: next ? "flex-start" as const : "flex-end" as const, [next ? "paddingLeft" : "paddingRight"]: pad[1] }, NO_RING]}>
        <Icon name={next ? "chev" : "left"} size={size} sw={sw} color={no ? off : color} />
      </Pressable>
    )
  }
  return <>{one(false)}{children}{one(true)}</>
}

/** wide: "15 Dec Today · Tue ⌄  ‹ ›". The arrows keep their place while they are used: the title's width changes from day to
 *  day, and they must not slip away from under the mouse */
export function DateSteps({ steps, children }: { steps: Steps; children: ReactNode }) {
  const t = useTheme()
  const w = useRef(0)
  const [hold, setHold] = useState(0)
  const keep = (f: () => void) => () => { setHold((x) => Math.max(x, w.current)); f() }
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} {...(Platform.OS === "web" ? { onPointerLeave: () => setHold(0) } : null)}>
      <View style={{ minWidth: hold }} ><View onLayout={(e) => { w.current = e.nativeEvent.layout.width }} style={{ alignSelf: "flex-start" }}>{children}</View></View>
      <View style={{ flexDirection: "row", marginLeft: 10 }}>
        <Arrows steps={{ ...steps, back: keep(steps.back), next: keep(steps.next) }} size={16} sw={1.9} box={{ h: 40 }} pad={[9, 9]} color={t.ink} />
      </View>
    </View>
  )
}

/** phones: the slim top bar (plus the safe area): "Orbit ⌄" or a back arrow · centre title · icons */
export function Bar({ label, back, title, onTitle, titleLabel, steps, right, menuExtra, plain }: {
  label?: string; back?: () => void; title?: string; onTitle?: () => void; titleLabel?: string; /** ‹ title › */ steps?: Steps; right?: ReactNode
  /** Timeline's Day / Week / Month row inside the menu */
  menuExtra?: (close: () => void) => ReactNode
  /** replaces the label (select mode: "2 selected") */
  plain?: ReactNode
}) {
  const top = useSafeAreaInsets().top
  const { t, lang, font } = useT()
  const th = useTheme()
  const s = useStore()
  const { barH } = useDims()
  const [menu, setMenu] = useState(false)
  const word = (
    <Pressable onPress={onTitle} disabled={!onTitle} accessibilityRole={onTitle ? "button" : undefined} accessibilityLabel={titleLabel} hitSlop={{ top: 12, bottom: 12 }}
      style={({ pressed }) => [{ maxWidth: "100%", height: steps ? 44 : undefined, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text numberOfLines={1} style={font(500, 14, { color: th.ink })}>{title}</Text>
    </Pressable>
  )
  return (
    <View style={{ paddingTop: top, zIndex: 5 }}>
      <View style={{ height: barH, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: EDGE, paddingRight: EDGE - 8.5 }}>
        {title != null && title !== "" && (
          <View pointerEvents="box-none" style={{ position: "absolute", left: 104, right: 128, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            {steps ? <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "center", maxWidth: "100%" }}><Arrows steps={steps} size={18} box={{ h: 44 }} pad={[11, 11]} color={th.sub}>{word}</Arrows></View> : word}
          </View>
        )}
        {plain ?? (back ? (
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={t.back} hitSlop={10} style={({ pressed }) => [{ width: 36, height: 40, marginLeft: -5, justifyContent: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
            <Icon name="back" />
          </Pressable>
        ) : (
          <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel={t.menu} hitSlop={10}
            style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 5, height: 40, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={(lang === "zh" ? cjk : inter)(600, 16, { color: th.ink })}>{label ?? t.appName}</Text>
            <View style={{ marginTop: 1 }}><Icon name="down" size={12} sw={2} color={th.sub} /></View>
            {s.sync === "error" && <View style={{ width: 5, height: 5, borderRadius: 3, marginLeft: 1, backgroundColor: th.danger }} />}
          </Pressable>
        ))}
        <View style={{ flexDirection: "row", alignItems: "center" }}>{right}</View>
      </View>
      <Menu open={menu} onClose={() => setMenu(false)} extra={menuExtra?.(() => setMenu(false))} />
    </View>
  )
}

/** phones: the page's title block with the element beside it; it scrolls away with the content. `number` = the big
 *  figure under the title (tag page, recap). `h` = the height it keeps free above the content. */
export function Hero({ title, sub, onPress, pressLabel, steps, number, unit, h, element = true, k = 1, color }: {
  /** ‹ › beside the title; where that has no room next to the element, beside the line under it, or on a line of their own */
  steps?: Steps
  title: string; color?: string; sub?: string; onPress?: () => void; pressLabel?: string; number?: string; unit?: string; h?: number; element?: boolean; k?: number
}) {
  const { lang } = useT()
  const th = useTheme()
  const { short, hero, w } = useDims()
  const zh = lang === "zh"
  const kk = k * (short ? 0.84 : 1)
  // the title's room: up to the element's body
  const [s, r] = ELEMENTS[th.id].hero, x0 = ELEMENTS[th.id].box[0]
  const room = element && th.element ? w - EDGE - (r + (s * (1 - kk)) / 2 + s * kk * (1 - x0)) - 6 : w - 2 * EDGE
  const long = [...title].reduce((a, c) => a + (c > "⺀" ? 1.75 : 1), 0)
  const size = Math.max(22, Math.min(33, 33 * Math.min(1, room / (long * 18.2))))
  const font = zh || /[⺀-￿]/.test(title) ? cjk : inter
  // judged by the longest date of the language, so the arrows do not change places from day to day
  const [subW, setSubW] = useState(0)
  const ARROWS = 12 + 20 + 14 + 20 + (th.id === "pearl" ? 14 : 0) /* its small moon hangs outside the body */, longest = Math.max(long, zh ? 7.5 : 6) * 18.2 * (size / 33)
  const at = !steps ? null : longest + ARROWS <= room ? "title" : subW + ARROWS <= room + 8 ? "sub" : "below"
  const arrows = steps && <Arrows steps={steps} size={20} box={{ h: 44 }} pad={[12, 7]} color={th.sub} />
  return (
    <View style={{ minHeight: h ?? hero }}>
      {element && <HeroElement k={kk} dy={short ? -2 : 0} />}
      <View style={{ marginTop: short ? 16 : 32, alignSelf: "flex-start" }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : "header"} accessibilityLabel={pressLabel ? `${title}, ${pressLabel}` : title} hitSlop={{ top: 10, bottom: sub ? 30 : 10 }}
            style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }, NO_RING]}>
            <Text numberOfLines={1} style={font(600, size, { color: color ?? th.ink, letterSpacing: font === cjk ? -0.3 : -0.028 * size, lineHeight: size * 1.16, maxWidth: room })}>{title}</Text>
          </Pressable>
          {at === "title" && <View style={{ flexDirection: "row", marginVertical: -10 }}>{arrows}</View>}
        </View>
        {sub ? (
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
            <Text numberOfLines={1} onPress={onPress} onLayout={(e) => setSubW(e.nativeEvent.layout.width)} accessible={false} style={(zh ? cjk : inter)(400, 14, { color: th.sub, lineHeight: 19, maxWidth: room + 8 })}>{sub}</Text>
            {at === "sub" && <View style={{ flexDirection: "row", marginVertical: -13 }}>{arrows}</View>}
          </View>
        ) : null}
        {at === "below" && <View style={{ flexDirection: "row", marginLeft: -19, marginTop: -4 }}>{arrows}</View>}
      </View>
      {number != null && (
        <>
          <Text style={inter(600, 58, { color: th.ink, letterSpacing: -2.6, lineHeight: 60, marginTop: sub ? 14 : 10 })}>{number}</Text>
          <Text style={(zh ? cjk : inter)(400, 14, { color: th.sub, marginTop: 5 })}>{unit}</Text>
        </>
      )}
    </View>
  )
}

/** a choice written as plain words: the chosen one is ink, semibold and underlined. Widths are kept from the semibold
 *  word, so nothing moves when the choice changes. `value` null = none chosen. */
export function Tabs<K extends string>({ items, value, onChange, size = 15, gap = 26, underline = true }: {
  items: { key: K; label: string }[]; value: K | null; onChange: (k: K) => void; size?: number; gap?: number; underline?: boolean
}) {
  const { font } = useT()
  const t = useTheme()
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", gap }}>
      {items.map((it) => {
        const on = it.key === value
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} hitSlop={{ top: 12, bottom: 10, left: gap / 2, right: gap / 2 }}
            style={({ pressed }) => [{ paddingBottom: 5, borderBottomWidth: 1.6, borderBottomColor: on && underline ? t.ink : "transparent", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text aria-hidden accessibilityElementsHidden importantForAccessibility="no" style={font(600, size, { opacity: 0 })}>{it.label}</Text>
            <Text style={[font(on ? 600 : 400, size, { color: on ? t.ink : t.sub, textAlign: "center" }), { position: "absolute", left: -6, right: -6, top: 0 }]}>{it.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** wide web: the one top row (72px): title · words to switch · icons. `chips(room)` goes just left of the icons (the
 *  active filter); `room` = the width it may take while every other piece keeps its size. */
export const TOP_ROW_H = 74
export function TopRow({ left, centre, right, chips }: { left: ReactNode; centre?: ReactNode; right?: ReactNode; chips?: (room: number) => ReactNode }) {
  const top = useSafeAreaInsets().top
  const [w, setW] = useState({ row: 0, left: 0, centre: 0, right: 0, chips: 0 })
  const on = (k: keyof typeof w) => (e: { nativeEvent: { layout: { width: number } } }) => {
    const x = Math.ceil(e.nativeEvent.layout.width)
    setW((o) => (o[k] === x ? o : { ...o, [k]: x }))
  }
  const inner = w.row - 2 * EDGE + 8.5
  const room = w.row ? inner - w.left - w.centre - w.right - 24 - 20 : 0
  // the words sit exactly in the middle while both sides fit in their half; otherwise the spare space is shared
  const half = (w.row - 2 * EDGE - (centre != null ? w.centre + 24 : 0)) / 2
  const even = w.row > 0 && w.left <= half && w.chips + w.right - 8.5 <= half
  // spacers give way first (flexShrink), so the title is never cut and is measured at its natural width
  const spacer = (x: number) => (even ? { width: Math.max(0, x), flexShrink: 1, minWidth: 0 } : { flex: 1 })
  return (
    <View style={{ paddingTop: top, zIndex: 5 }}>
      <View onLayout={on("row")} style={{ height: TOP_ROW_H, paddingLeft: EDGE, paddingRight: EDGE - 8.5, flexDirection: "row", alignItems: "center" }}>
        <View onLayout={on("left")} style={{ flexShrink: 0, flexDirection: "row", alignItems: "center" }}>{left}</View>
        <View style={spacer(half - w.left)} />
        {centre != null && <View onLayout={on("centre")} style={{ flexShrink: 0, marginHorizontal: 12 }}>{centre}</View>}
        <View style={spacer(half - w.chips - w.right + 8.5)} />
        <View onLayout={on("chips")} style={{ flexShrink: 0 }}>{chips?.(Math.max(0, room))}</View>
        <View onLayout={on("right")} style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 2 }}>{right}</View>
      </View>
    </View>
  )
}

/** wide web: "16 Dec  Today ⌄" at the left of the top row; tap = the menu (pages, dates, settings) */
export function TitleButton({ big, small, onPress, label }: { big: string; small?: string; onPress?: () => void; label?: string }) {
  const zh = useT().lang === "zh"
  const t = useTheme()
  const s = useStore()
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : "header"} accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "baseline", flexShrink: 1, minWidth: 0, opacity: pressed ? 0.55 : 1 }, NO_RING]}>
      <Text numberOfLines={1} style={(zh ? cjk : inter)(600, 22, { color: t.ink, letterSpacing: zh ? -0.2 : -0.44 })}>{big}</Text>
      {small ? <Text numberOfLines={1} style={(zh ? cjk : inter)(400, 14, { color: t.sub, marginLeft: 10, flexShrink: 1 })}>{small}</Text> : null}
      {onPress && <View style={{ marginLeft: 5, alignSelf: "center", marginTop: 5 }}><Icon name="down" size={12} sw={2} color={t.sub} /></View>}
      {onPress && s.sync === "error" && <View style={{ width: 5, height: 5, borderRadius: 3, marginLeft: 5, alignSelf: "center", marginTop: 5, backgroundColor: t.danger }} />}
    </Pressable>
  )
}

/** wide web, Board and Recap: the title (opens the menu) · Timeline Board Recap · icons */
export function PageRow({ page, big, small, right }: { page: "board" | "recap"; big: string; small: string; right?: ReactNode }) {
  const { t } = useT()
  const [menu, setMenu] = useState(false)
  return (
    <>
      <TopRow left={<TitleButton big={big} small={small} label={t.menu} onPress={() => setMenu(true)} />} right={right}
        centre={<Tabs value={page as "timeline" | "board" | "recap"} size={14} gap={28} items={PAGES.map((p) => ({ key: p.key, label: t.menuItems[p.key] }))}
          onChange={(k) => { if (k !== page) router.replace(PAGES.find((p) => p.key === k)!.path as any) }} />} />
      <Menu open={menu} onClose={() => setMenu(false)} />
    </>
  )
}
