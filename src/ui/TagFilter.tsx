/** the global tag filter: the sheet / panel from the filter button, and the words that show it is on */
import { useEffect, useState } from "react"
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { usePhone } from "./compact"
import { Enter } from "./Enter"
import { AccentCheck, Icon } from "./Icon"
import { columnLeft } from "./Screen"
import { Divider, Popover, Row, Sheet, SheetTitle, useSheetTone } from "./Sheet"
import { dotColor, useTagColor } from "./tagColor"
import { TagChip } from "./TagChip"
import { TagColorPopover } from "./TagColorPicker"
import { useTheme } from "./ThemeProvider"
import { cjk, EDGE, NO_RING } from "./theme"

/** All, then every tag with its number of notes and a tick; rows toggle and it stays open. Hold a tag = its colour. */
export function TagFilterMenu({ open, onClose, tags, total, filter, onToggle, onAll }: {
  open: boolean; onClose: () => void; tags: { tag: string; count: number }[]; total: number; filter: string[]; onToggle: (tag: string) => void; onAll: () => void
}) {
  const top = useSafeAreaInsets().top
  const { classic } = useTheme()
  const phone = usePhone()
  const { width: winW } = useWindowDimensions()
  const { t, font } = useT()
  const tone = useSheetTone()
  const color = useTagColor()
  const chosen = new Set(filter.map((x) => x.toLowerCase()))
  const [pick, setPick] = useState<{ tag: string; at: { x: number; y: number } } | null>(null)
  const big = phone && !classic, size = big ? 17 : 15
  const line = (name: string, n: number, on: boolean, c?: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
      <Text numberOfLines={1} style={cjk(on ? 600 : 400, size, { color: tone.ink, flexShrink: 1 })}>{name}</Text>
      {c && <View style={{ width: 7, height: 7, borderRadius: 4, marginLeft: 8, backgroundColor: dotColor(c, tone) }} />}
      <Text style={cjk(400, big ? 14 : 13, { color: tone.sub, marginLeft: 9 })}>{n}</Text>
    </View>
  )
  const body = (
    <>
      {!classic && <SheetTitle right={phone ? (
        <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12} style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}><Text style={font(500, 15, { color: tone.ink })}>{t.done}</Text></Pressable>
      ) : undefined}>{t.tagsLabel}</SheetTitle>}
      <Row compact={!big} label={line(t.all, total, !filter.length)} on={!filter.length} onPress={onAll} right={!filter.length ? <AccentCheck /> : undefined} />
      <Divider gap={big ? 12 : 8} />
      {tags.map(({ tag, count }) => {
        const on = chosen.has(tag.toLowerCase())
        return (
          <Pressable key={tag} onPress={() => onToggle(tag)} delayLongPress={420} onLongPress={(e) => setPick({ tag, at: { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } })}
            accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={tag}
            style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: big ? 43 : 38, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            {line(tag, count, on, color(tag))}
            {on && <AccentCheck />}
          </Pressable>
        )
      })}
      <Text style={font(400, 12, { color: tone.sub, marginTop: 10, lineHeight: 17 })}>{t.filterFoot}</Text>
      <TagColorPopover tag={pick?.tag ?? null} at={pick?.at ?? null} onClose={() => setPick(null)} />
    </>
  )
  if (phone && classic) return <Popover open={open} onClose={onClose} width={248} origin="top right" at={{ top: top + 50, right: 10 }}>{body}</Popover>
  if (phone) return <Sheet open={open} onClose={onClose}>{body}</Sheet>
  return <Popover open={open} onClose={onClose} width={272} origin="top right" at={{ top: top + 64, right: columnLeft(winW) + 12 }}>{body}</Popover>
}

/** phones, while a filter is on: the chosen tags as words under the top bar, and × to clear */
export function FilterStrip({ filter, onClear, onOpen }: { filter: string[]; onClear: () => void; onOpen: () => void }) {
  const { t } = useT()
  const th = useTheme()
  if (!filter.length) return null
  return (
    <Enter duration={180} dy={-4} layer={false} style={{ flexDirection: "row", alignItems: "center", height: 32, paddingLeft: EDGE, paddingRight: EDGE - 8, zIndex: 4 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 7, alignItems: "center" }}>
        {filter.map((tag) => (
          <Pressable key={tag} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${t.filterTags}: ${tag}`} hitSlop={6} style={NO_RING}>
            <TagChip tag={tag} on={th} size={13.5} dot />
          </Pressable>
        ))}
      </ScrollView>
      <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel={t.clearFilter} hitSlop={8}
        style={({ pressed }) => [{ width: 34, height: 32, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name="close" size={15} color={th.dark ? th.ink : th.sub} />
      </Pressable>
    </Enter>
  )
}

/** wide web, inside the top row just left of the icons: up to 2 chosen tags, "+N", and × to clear, within `room` px.
 *  Every piece is measured once in a hidden copy, then as many as fit are shown. If not even one fits, nothing shows and
 *  `onFit(false)` lets the filter button carry the count. */
export function FilterChips({ filter, onClear, onOpen, onFit, room: avail }: { filter: string[]; onClear: () => void; onOpen: () => void; onFit: (fits: boolean) => void; room: number }) {
  const { t, font } = useT()
  const th = useTheme()
  const [w, setW] = useState<Record<string, number>>({})
  const shown = filter.slice(0, 2)
  const GAP = 7
  const need = (k: number) => {
    if (!shown.slice(0, k).every((tag) => w[`c:${tag}`])) return Infinity
    const more = filter.length - k
    return shown.slice(0, k).reduce((a, tag) => a + w[`c:${tag}`] + GAP, 0) + (more > 0 ? (w[`m:${more}`] ?? 24) + GAP : 0) + 32
  }
  const measured = shown.every((tag) => w[`c:${tag}`]) && avail > 0
  let k = 0
  for (let i = shown.length; i >= 1; i--) if (need(i) <= avail) { k = i; break }
  const fits = !filter.length || !measured || k > 0
  useEffect(() => onFit(fits), [fits]) // eslint-disable-line react-hooks/exhaustive-deps
  const size = (key: string) => (e: { nativeEvent: { layout: { width: number } } }) => { const x = Math.ceil(e.nativeEvent.layout.width); setW((m) => (m[key] === x ? m : { ...m, [key]: x })) }
  const chip = (tag: string, key: string, measure?: boolean) => (
    <Pressable key={key} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${t.filterTags}: ${tag}`} disabled={measure} hitSlop={8} onLayout={measure ? size(`c:${tag}`) : undefined} style={[{ flexShrink: 0 }, NO_RING]}>
      <TagChip tag={tag} on={th} size={13} maxWidth={130} dot />
    </Pressable>
  )
  const moreN = filter.length - (k || shown.length)
  const more = (n: number, measure?: boolean) => (
    <Pressable key={`m${measure ? "x" : ""}`} onPress={onOpen} accessibilityLabel={t.filterTags} disabled={measure} onLayout={measure ? size(`m:${n}`) : undefined} style={[{ flexShrink: 0 }, NO_RING]}>
      <Text style={font(500, 13, { color: th.sub })}>+{n}</Text>
    </Pressable>
  )
  return (
    <View style={{ height: 38, flexDirection: "row", alignItems: "center", marginRight: k > 0 ? 6 : 0 }}>
      {/* hidden copy, only to measure the natural widths */}
      {filter.length > 0 && (
        <View pointerEvents="none" aria-hidden style={{ position: "absolute", right: 0, top: 0, width: 2000, overflow: "hidden", flexDirection: "row", alignItems: "flex-start", opacity: 0 }}>
          {shown.map((tag) => chip(tag, `x:${tag}`, true))}
          {filter.length > 1 && more(filter.length - 1, true)}
          {filter.length > 2 && more(filter.length - 2, true)}
        </View>
      )}
      {filter.length > 0 && k > 0 && (
        <Enter duration={180} dy={-3} style={{ flexDirection: "row", alignItems: "center", gap: GAP }}>
          {shown.slice(0, k).map((tag) => chip(tag, tag))}
          {moreN > 0 && more(moreN)}
          <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel={t.clearFilter} hitSlop={8}
            style={({ pressed }) => [{ width: 20, height: 30, marginLeft: -4, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Icon name="close" size={14} color={th.dark ? th.ink : th.sub} />
          </Pressable>
        </Enter>
      )}
    </View>
  )
}
