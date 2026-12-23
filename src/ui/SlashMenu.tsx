/** the "/" commands of the writing box (lib/compose: SLASH): each with a small icon, its name and, in grey, what it types.
 *  The marks (To do · Doing · Done · Important) come first, a thin line after them, then the formats.
 *  SlashList = the small list that floats above the box on wide screens; phones show them as pills (Composer). */
import { useEffect, useRef } from "react"
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native"
import { isMark, SLASH, type SlashItem, type SlashKind } from "../lib/compose"
import { STATUS_PHASE } from "../lib/moon"
import { useT } from "../lib/lang"
import { alpha } from "../lib/themes"
import { Icon, Phase, type IconName } from "./Icon"
import { backing, Frosted, useSheetTone } from "./Sheet"
import { useTheme } from "./ThemeProvider"
import { inter, NO_RING } from "./theme"

export const SLASH_HINT = Object.fromEntries(SLASH.map((s) => [s.kind, s.hint])) as Record<SlashItem, string>
/** bold and italic are drawn as letters, like the format buttons */
const ICONS: Record<SlashKind, IconName | null> = { title: "heading", bullet: "list", number: "numbers", check: "checklist", quote: "quote", code: "code", divider: "rule", bold: null, italic: null, link: "link" }

export function SlashIcon({ kind, color, size = 15 }: { kind: SlashItem; color: string; size?: number }) {
  if (kind === "star") return <Icon name="star" size={size} color={color} sw={1.6} />
  if (isMark(kind)) return <Phase r={size * 0.34} f={STATUS_PHASE[kind]} color={color} ring={color} />
  const name = ICONS[kind]
  if (name) return <Icon name={name} size={size} color={color} sw={1.6} />
  return <Text selectable={false} style={kind === "bold" ? inter(700, size - 1, { color }) : inter(500, size - 1, { color, fontStyle: "italic" })}>{kind === "bold" ? "B" : "I"}</Text>
}

const ROW = 34, PAD = 5, SEP = 9
/** the last mark, when formats follow it: a thin line goes after it (-1 = none) */
export function sepAfter(items: readonly SlashItem[]): number {
  let i = -1
  while (i + 1 < items.length && isMark(items[i + 1])) i++
  return i >= 0 && i < items.length - 1 ? i : -1
}
export const SLASH_W = 240
/** 8 rows, and half of the next one so it shows there is more */
export const SLASH_MAX_H = 2 * PAD + 8.5 * ROW

/** web: a mouse down here must not take the focus from the text */
const KEEP = { onMouseDown: (e: any) => e.preventDefault(), tabIndex: -1 } as object

export function SlashList({ items, active, onActive, onPick, maxH = SLASH_MAX_H }: {
  items: SlashItem[]; active: number; onActive: (i: number) => void; onPick: (k: SlashItem) => void; maxH?: number
}) {
  const th = useTheme()
  const tone = useSheetTone()
  const { t, font } = useT()
  const scroll = useRef<ScrollViewInstance>(null), y = useRef(0)
  // the mouse takes the row only when it really moves: the browser also reports a "move" when the list changes under a
  // resting pointer, and that would take the row back from the arrow keys
  const mouse = useRef<{ x: number; y: number } | null>(null)
  const moved = (e: any, i: number) => {
    const at = { x: e.nativeEvent?.screenX ?? 0, y: e.nativeEvent?.screenY ?? 0 }, was = mouse.current
    mouse.current = at
    if (was && (was.x !== at.x || was.y !== at.y) && i !== active) onActive(i)
  }
  const cut = sepAfter(items)
  const h = Math.min(maxH, 2 * PAD + items.length * ROW + (cut >= 0 ? SEP : 0))
  // the keyboard's row stays in sight
  useEffect(() => {
    const top = active * ROW + (cut >= 0 && active > cut ? SEP : 0)
    const to = top < y.current ? top : top + ROW + 2 * PAD > y.current + h ? top + ROW + 2 * PAD - h : null
    if (to != null) { y.current = to; scroll.current?.scrollTo({ y: to, animated: false }) }
  }, [active, h, cut])
  const body = (
    <ScrollView ref={scroll} onScroll={(e) => { y.current = e.nativeEvent.contentOffset.y }} scrollEventThrottle={16} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="always"
      accessibilityRole="menu" accessibilityLabel={t.slashMenu} style={{ maxHeight: maxH, flexGrow: 0, borderRadius: 14 }} contentContainerStyle={{ padding: PAD }}>
      {items.map((k, i) => [
        <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="menuitem" accessibilityLabel={t.slash[k]} aria-selected={i === active} {...KEEP} {...({ onMouseMove: (e: any) => moved(e, i) } as object)}
          style={[{ flexDirection: "row", alignItems: "center", height: ROW, borderRadius: 9, paddingLeft: 9, paddingRight: 11, backgroundColor: i === active ? alpha(tone.ink, tone.dark ? 0.1 : 0.055) : "transparent" }, NO_RING]}>
          <View style={{ width: 20, alignItems: "center" }}><SlashIcon kind={k} color={tone.ink} /></View>
          <Text numberOfLines={1} selectable={false} style={font(400, 14, { color: tone.ink, marginLeft: 10, flexShrink: 1 })}>{t.slash[k]}</Text>
          <View style={{ flex: 1, minWidth: 12 }} />
          <Text selectable={false} style={inter(400, 12, { color: tone.sub })}>{SLASH_HINT[k]}</Text>
        </Pressable>,
        i === cut && <View key="sep" style={{ height: 1, marginVertical: (SEP - 1) / 2, marginHorizontal: 9, backgroundColor: alpha(tone.ink, tone.dark ? 0.14 : 0.09) }} />,
      ])}
    </ScrollView>
  )
  // glass: a lighter shadow than the big panels', it is a small thing just above the box (Classic Grey keeps its flat one)
  const dark = th.classic?.panel.dark ?? th.dark
  if (th.surface === "glass") return <Frosted radius={14} style={[backing(th), !th.classic?.flat && { boxShadow: dark ? "0px 10px 28px rgba(20,24,30,0.26)" : "0px 8px 24px rgba(50,60,80,0.10)" }]}>{body}</Frosted>
  return <View style={{ borderRadius: 14, backgroundColor: th.sheet, boxShadow: th.dark ? "0px 0px 0px 1px rgba(255,255,255,0.10), 0px 12px 32px rgba(0,0,0,0.45)" : "0px 0px 0px 0.5px rgba(16,17,20,0.08), 0px 8px 24px rgba(16,17,20,0.08)" }}>{body}</View>
}
