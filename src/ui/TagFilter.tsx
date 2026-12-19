/** the words that show the filter is on (the filter itself: ui/ViewSheets): its tags as chips, its statuses and the
 *  star as plain pills */
import { useEffect, useState } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import { useT } from "../lib/lang"
import { alpha } from "../lib/themes"
import type { Piece } from "../lib/views"
import { Enter } from "./Enter"
import { Icon } from "./Icon"
import { TagChip } from "./TagChip"
import { useTheme } from "./ThemeProvider"
import { cjk, EDGE, NO_RING } from "./theme"

/** phones, while a filter is on: the chosen tags as words under the top bar, and × to clear */
export function FilterStrip({ filter, onClear, onOpen }: { filter: Piece[]; onClear: () => void; onOpen: () => void }) {
  const { t } = useT()
  const th = useTheme()
  if (!filter.length) return null
  return (
    <Enter duration={180} dy={-4} layer={false} style={{ flexDirection: "row", alignItems: "center", height: 32, paddingLeft: EDGE, paddingRight: EDGE - 8, zIndex: 4 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 7, alignItems: "center" }}>
        {filter.map((p) => (
          <Pressable key={p.key} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${t.saved.filter}: ${p.label}`} hitSlop={6} style={NO_RING}>
            <Chip piece={p} size={13.5} />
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
export function FilterChips({ filter, onClear, onOpen, onFit, room: avail }: { filter: Piece[]; onClear: () => void; onOpen: () => void; onFit: (fits: boolean) => void; room: number }) {
  const { t, font } = useT()
  const th = useTheme()
  const [w, setW] = useState<Record<string, number>>({})
  const shown = filter.slice(0, 2)
  const GAP = 7
  const need = (k: number) => {
    if (!shown.slice(0, k).every((p) => w[`c:${p.key}`])) return Infinity
    const more = filter.length - k
    return shown.slice(0, k).reduce((a, p) => a + w[`c:${p.key}`] + GAP, 0) + (more > 0 ? (w[`m:${more}`] ?? 24) + GAP : 0) + 32
  }
  const measured = shown.every((p) => w[`c:${p.key}`]) && avail > 0
  let k = 0
  for (let i = shown.length; i >= 1; i--) if (need(i) <= avail) { k = i; break }
  const fits = !filter.length || !measured || k > 0
  useEffect(() => onFit(fits), [fits]) // eslint-disable-line react-hooks/exhaustive-deps
  const size = (key: string) => (e: { nativeEvent: { layout: { width: number } } }) => { const x = Math.ceil(e.nativeEvent.layout.width); setW((m) => (m[key] === x ? m : { ...m, [key]: x })) }
  const chip = (p: Piece, key: string, measure?: boolean) => (
    <Pressable key={key} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${t.saved.filter}: ${p.label}`} disabled={measure} hitSlop={8} onLayout={measure ? size(`c:${p.key}`) : undefined} style={[{ flexShrink: 0 }, NO_RING]}>
      <Chip piece={p} size={13} maxWidth={130} />
    </Pressable>
  )
  const moreN = filter.length - (k || shown.length)
  const more = (n: number, measure?: boolean) => (
    <Pressable key={`m${measure ? "x" : ""}`} onPress={onOpen} accessibilityLabel={t.saved.filter} disabled={measure} onLayout={measure ? size(`m:${n}`) : undefined} style={[{ flexShrink: 0 }, NO_RING]}>
      <Text style={font(500, 13, { color: th.sub })}>+{n}</Text>
    </Pressable>
  )
  return (
    <View style={{ height: 38, flexDirection: "row", alignItems: "center", marginRight: k > 0 ? 6 : 0 }}>
      {/* hidden copy, only to measure the natural widths */}
      {filter.length > 0 && (
        <View pointerEvents="none" aria-hidden style={{ position: "absolute", right: 0, top: 0, width: 2000, overflow: "hidden", flexDirection: "row", alignItems: "flex-start", opacity: 0 }}>
          {shown.map((p) => chip(p, `x:${p.key}`, true))}
          {filter.length > 1 && more(filter.length - 1, true)}
          {filter.length > 2 && more(filter.length - 2, true)}
        </View>
      )}
      {filter.length > 0 && k > 0 && (
        <Enter duration={180} dy={-3} style={{ flexDirection: "row", alignItems: "center", gap: GAP }}>
          {shown.slice(0, k).map((p) => chip(p, p.key))}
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

/** a tag as its chip; a status or the star as a plain pill of the same size */
function Chip({ piece, size, maxWidth }: { piece: Piece; size: number; maxWidth?: number }) {
  const th = useTheme()
  if (piece.tag) return <TagChip tag={piece.tag} on={th} size={size} maxWidth={maxWidth} dot />
  const h = Math.round(size * 1.6) + (th.classic ? 4 : 0)
  return (
    <View style={{ height: h, borderRadius: h / 2, paddingHorizontal: Math.round(size * 0.75), justifyContent: "center", maxWidth, boxShadow: `inset 0px 0px 0px 1px ${alpha(th.ink, 0.2)}` }}>
      <Text numberOfLines={1} style={cjk(500, size - 0.5, { color: th.ink })}>{piece.label}</Text>
    </View>
  )
}
