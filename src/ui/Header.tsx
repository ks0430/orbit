import { router } from "expo-router"
import { useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { SPANS, type Span } from "../lib/calendar"
import { useT } from "../lib/lang"
import { ELEMENTS } from "../lib/themes"
import { useStore } from "../lib/store"
import { Arrows, type Steps } from "./Arrows"
import { ClassicBar, ClassicHero, ClassicTitle, RoundButton, Segmented } from "./Classic"
import { useDims } from "./compact"
import { HeroElement } from "./Element"
import { Icon, type IconName } from "./Icon"
import { Menu, PAGES } from "./Menu"
import { useTheme } from "./ThemeProvider"
import { cjk, EDGE, inter, NO_RING } from "./theme"

/** a plain icon with a comfortable tap area; `on` = a small ink dot (a filter is active), or the count when given */
export function IconButton({ icon, onPress, label, on, badge, size = 18, off }: { icon: IconName; onPress?: () => void; label: string; on?: boolean; badge?: number; size?: number; /** nothing to do now: pale */ off?: boolean }) {
  const t = useTheme()
  if (t.classic) return <RoundButton icon={icon} onPress={onPress} label={label} on={on} badge={badge} off={off} />
  return (
    <Pressable onPress={onPress} disabled={off} aria-disabled={off} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => [{ width: 35, height: 40, alignItems: "center", justifyContent: "center", opacity: off ? 0.28 : pressed ? 0.45 : 1 }, NO_RING]}>
      <Icon name={icon} size={size} />
      {badge ? <Text style={[inter(600, 10.5, { color: t.ink }), { position: "absolute", right: 1, top: 4 }]}>{badge}</Text>
        : on ? <View style={{ position: "absolute", right: 5, top: 9, width: 6, height: 6, borderRadius: 3, backgroundColor: t.ink }} /> : null}
    </Pressable>
  )
}

/** wide: "‹ Today · Tue 15 Dec ›" beside the title; a tap on the date opens the calendar. While the arrows are in use the
 *  date keeps the widest room it had: its width changes from day to day, and › must not slip away from under the mouse */
export function DateNav({ steps, label, onPress, pressLabel }: { steps: Steps; label: string; onPress?: () => void; pressLabel?: string }) {
  const t = useTheme()
  const { font } = useT()
  const w = useRef(0)
  const [hold, setHold] = useState(0)
  const keep = (f: () => void) => () => { setHold((x) => Math.max(x, w.current)); f() }
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} {...(Platform.OS === "web" ? { onPointerLeave: () => setHold(0) } : null)}>
      <Arrows steps={{ ...steps, back: keep(steps.back), next: keep(steps.next) }} size={t.classic ? 15 : 16} sw={1.9} box={{ h: 40 }} pad={[8, 8]} color={t.sub}>
        <View style={{ minWidth: hold, alignItems: "center" }}>
          <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={pressLabel ? `${label}, ${pressLabel}` : label} hitSlop={{ top: 10, bottom: 10 }}
            {...({ dataSet: { date: "1" } } as object)} onLayout={(e) => { w.current = e.nativeEvent.layout.width }}
            style={({ pressed }) => [{ height: 40, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text numberOfLines={1} style={font(t.classic ? 500 : 600, 15, { color: t.ink, fontVariant: ["tabular-nums"] })}>{label}</Text>
          </Pressable>
        </View>
      </Arrows>
    </View>
  )
}

/** "Today": shown while today is not on the page; one tap leads back. Wide: at the head of the top row's icons, on the
 *  right. (Beside the date it made the left side wider than its half of the row, and the words in the middle moved
 *  away from under the mouse.) Phones: at the end of the span row */
export function TodayButton({ onPress }: { onPress: () => void }) {
  const { t, font } = useT()
  const th = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t.goToday} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} {...({ dataSet: { gotoday: "1" } } as object)}
      style={({ pressed }) => [{ height: 28, paddingHorizontal: 11, borderRadius: 14, borderWidth: 1, borderColor: th.ring, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text numberOfLines={1} style={font(500, 12.5, { color: th.ink })}>{t.today}</Text>
    </Pressable>
  )
}

/** Day · Week · Month · All: always in sight, on every span. Wide: in the middle of the top row. Phones (`full`): a slim
 *  row of its own under the bar, the words spread across it. Classic: the pill switch; elsewhere plain words, the chosen one
 *  underlined */
export function SpanSwitch({ value, onChange, full }: { value: Span; onChange: (s: Span) => void; full?: boolean }) {
  const { t, font } = useT()
  const winW = useWindowDimensions().width
  const th = useTheme()
  const items = SPANS.map((k) => ({ key: k, label: t.scopes[k] }))
  if (th.classic) return <Segmented items={items} value={value} onChange={onChange} roomy full={full} hook="span" label={t.span} />
  if (!full) return <PlainTabs items={items} value={value} onChange={onChange} size={14} gap={28} hook="span" label={t.span} />
  // a small phone (320 wide) with "Today" beside it: each word takes its own width (never wrapped), a little smaller
  const narrow = winW < 350
  return (
    <View accessibilityRole="tablist" accessibilityLabel={t.span} style={{ flexDirection: "row", height: 36 }}>
      {items.map((it) => {
        const on = it.key === value
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="tab" aria-selected={on} {...({ dataSet: { span: it.key } } as object)}
            style={({ pressed }) => [{ flexGrow: 1, flexShrink: 1, flexBasis: "auto", minWidth: 0, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <View style={{ paddingTop: 2, paddingBottom: 4, borderBottomWidth: 1.6, borderBottomColor: on ? th.ink : "transparent" }}>
              <Text numberOfLines={1} style={font(on ? 600 : 400, narrow ? 13.5 : 14.5, { color: on ? th.ink : th.sub })}>{it.label}</Text>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

/** phones: the slim top bar (plus the safe area): "Orbit ⌄" or a back arrow · centre title · icons */
export function Bar(p: BarProps) {
  return useTheme().classic ? <ClassicBar {...p} /> : <PlainBar {...p} />
}
export type BarProps = {
  label?: string; back?: () => void; title?: string; onTitle?: () => void; titleLabel?: string; /** ‹ title › */ steps?: Steps; right?: ReactNode
  /** how many icons stand at the right (3 unless said): with fewer the title has more room, and stands in the middle */
  icons?: number
  /** replaces the label (select mode: "2 selected") */
  plain?: ReactNode
}
function PlainBar({ label, back, title, onTitle, titleLabel, steps, right, plain, icons = 3 }: BarProps) {
  const top = useSafeAreaInsets().top
  const { t, lang, font } = useT()
  const th = useTheme()
  const s = useStore()
  const { barH, w: winW } = useDims()
  const [menu, setMenu] = useState(false)
  const [labelW, setLabelW] = useState(0) // a saved view's name can be long: the centre title keeps clear of it
  const narrow = winW - Math.max(104, EDGE + labelW + 10) - Math.max(104, 23 + 35 * icons) < 170
  const word = (
    <Pressable onPress={onTitle} disabled={!onTitle} accessibilityRole={onTitle ? "button" : undefined} accessibilityLabel={titleLabel} hitSlop={{ top: 12, bottom: 12 }}
      style={({ pressed }) => [{ maxWidth: "100%", flexShrink: 1, minWidth: 0, height: steps ? 44 : undefined, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text numberOfLines={1} style={font(500, 14, { color: th.ink })}>{title}</Text>
    </Pressable>
  )
  return (
    <View style={{ paddingTop: top, zIndex: 5 }}>
      <View style={{ height: barH, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: EDGE, paddingRight: EDGE - 8.5 }}>
        {title != null && title !== "" && (
          <View pointerEvents="box-none" style={{ position: "absolute", left: Math.max(104, EDGE + labelW + 10), right: Math.max(104, 23 + 35 * icons), top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            {steps ? <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "center", maxWidth: "100%" }}><Arrows steps={steps} size={18} box={{ h: 44 }} pad={narrow ? [3, 3] : [11, 11]} color={th.sub}>{word}</Arrows></View> : word}
          </View>
        )}
        {plain ?? (back ? (
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={t.back} hitSlop={10} style={({ pressed }) => [{ width: 36, height: 40, marginLeft: -5, justifyContent: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
            <Icon name="back" />
          </Pressable>
        ) : (
          <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel={t.menu} hitSlop={10} onLayout={(e) => setLabelW(Math.ceil(e.nativeEvent.layout.width))}
            style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 5, height: 40, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text numberOfLines={1} style={(lang === "zh" || /[⺀-￿]/.test(label ?? "") ? cjk : inter)(600, 16, { color: th.ink, maxWidth: Math.round(winW * 0.34) })}>{label ?? t.appName}</Text>
            <View style={{ marginTop: 1 }}><Icon name="down" size={12} sw={2} color={th.sub} /></View>
            {s.sync === "error" && <View style={{ width: 5, height: 5, borderRadius: 3, marginLeft: 1, backgroundColor: th.danger }} />}
          </Pressable>
        ))}
        <View style={{ flexDirection: "row", alignItems: "center" }}>{right}</View>
      </View>
      <Menu open={menu} onClose={() => setMenu(false)} />
    </View>
  )
}

/** phones: the page's title block with the element beside it; it scrolls away with the content. `number` = the big
 *  figure under the title (tag page, recap). `h` = the height it keeps free above the content. */
export function Hero(p: HeroProps) {
  return useTheme().classic ? <ClassicHero {...p} /> : <PlainHero {...p} />
}
export type HeroProps = {
  /** ‹ › beside the title; where that has no room next to the element, beside the line under it, or on a line of their own */
  steps?: Steps
  title: string; color?: string; sub?: string; onPress?: () => void; pressLabel?: string; number?: string; unit?: string; h?: number; element?: boolean; k?: number
}
function PlainHero({ title, sub, onPress, pressLabel, steps, number, unit, h, element = true, k = 1, color }: HeroProps) {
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
export function Tabs<K extends string>(p: TabsProps<K>) {
  return useTheme().classic ? <Segmented items={p.items} value={p.value} onChange={p.onChange} large={p.size === 14} /> : <PlainTabs {...p} />
}
type TabsProps<K extends string> = {
  items: { key: K; label: string }[]; value: K | null; onChange: (k: K) => void; size?: number; gap?: number; underline?: boolean
  /** web: each choice carries data-<hook>="<key>"; `label` names the group */
  hook?: string; label?: string
}
function PlainTabs<K extends string>({ items, value, onChange, size = 15, gap = 26, underline = true, hook, label }: TabsProps<K>) {
  const { font } = useT()
  const t = useTheme()
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: "row", gap }}>
      {items.map((it) => {
        const on = it.key === value
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} accessibilityRole="tab" aria-selected={on} hitSlop={{ top: 12, bottom: 10, left: gap / 2, right: gap / 2 }}
            {...(hook ? ({ dataSet: { [hook]: it.key } } as object) : null)}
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
  // Classic: round buttons on the panels' edge; else bare icons whose boxes reach a little past the margin
  const [pad, over, height, gap] = useTheme().classic ? [18, 0, 72, 10] : [EDGE, 8.5, TOP_ROW_H, 2]
  const [w, setW] = useState({ row: 0, left: 0, centre: 0, right: 0, chips: 0 })
  const on = (k: keyof typeof w) => (e: { nativeEvent: { layout: { width: number } } }) => {
    const x = Math.ceil(e.nativeEvent.layout.width)
    setW((o) => (o[k] === x ? o : { ...o, [k]: x }))
  }
  // the words stand exactly in the middle of the row, laid over it (so nothing beside them can nudge them, not even for
  // the frame a new date takes to be measured), while both sides keep clear of them; only when a side would reach them
  // do they join the row and share the spare room. Before the first measure they stand in the middle too.
  const gapC = 12
  const halfFree = w.row ? (w.row - w.centre) / 2 - gapC : 0 // from the row's edge to just short of the words
  const fits = centre == null || !w.row || (w.left + pad <= halfFree && w.chips + w.right + pad - over <= halfFree)
  // the filter chips may take what is left of the right half (laid over) or of the whole row (in the row)
  const room = !w.row ? 0 : fits && centre != null ? halfFree - (pad - over) - w.right - 20 : w.row - 2 * pad + over - w.left - w.centre - w.right - 2 * gapC - 20
  return (
    <View style={{ paddingTop: top, zIndex: 5 }}>
      <View onLayout={on("row")} style={{ height, paddingLeft: pad, paddingRight: pad - over, flexDirection: "row", alignItems: "center" }}>
        <View onLayout={on("left")} style={{ flexShrink: 0, flexDirection: "row", alignItems: "center" }}>{left}</View>
        <View style={{ flex: 1, minWidth: 0 }} />
        {centre != null && !fits && <View onLayout={on("centre")} style={{ flexShrink: 0, marginHorizontal: gapC }}>{centre}</View>}
        {centre != null && !fits && <View style={{ flex: 1, minWidth: 0 }} />}
        <View onLayout={on("chips")} style={{ flexShrink: 0 }}>{chips?.(Math.max(0, room))}</View>
        <View onLayout={on("right")} style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap }}>{right}</View>
        {centre != null && fits && (
          <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
            <View onLayout={on("centre")} style={{ flexShrink: 0 }}>{centre}</View>
          </View>
        )}
      </View>
    </View>
  )
}

/** wide web: "Orbit ⌄" (Board, Recap: the page's name and a small line) at the left of the top row; tap = the menu */
export function TitleButton(p: TitleProps) {
  return useTheme().classic ? <ClassicTitle {...p} /> : <PlainTitle {...p} />
}
export type TitleProps = { big: string; small?: string; onPress?: () => void; label?: string }
function PlainTitle({ big, small, onPress, label }: TitleProps) {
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
