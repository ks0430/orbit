/** picking a tag's colour: grey / default (clears the stored colour) + the 7 palette colours + a custom one. The swatch
 *  row is shared by the tag page and the small popover opened from a tag's name (Tags view) or the filter. The custom
 *  editor is also the Appearance page's background colour picker. */
import { LinearGradient } from "expo-linear-gradient"
import { createElement, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native"
import { hexToHsl, hslToHex, normalizeHex } from "../lib/colour"
import { useT } from "../lib/lang"
import { TAG_COLORS } from "../lib/notes"
import { useStore } from "../lib/store"
import { Enter } from "./Enter"
import { Icon } from "./Icon"
import { Popover, useSheetTone } from "./Sheet"
import { TagChip } from "./TagChip"
import { useTagColor } from "./tagColor"
import { useTheme } from "./ThemeProvider"
import { cjk, inter, NO_RING } from "./theme"
import { KEYBOARD } from "../lib/keyboard"

export function ColourSwatches({ tag, onPicked, size = 24 }: { tag: string; onPicked?: () => void; size?: number }) {
  const s = useStore()
  const { t } = useT()
  const tone = useSheetTone()
  const current = useTagColor()(tag)
  const items: { c: string | undefined; name: string }[] = [{ c: undefined, name: t.colourDefault }, ...TAG_COLORS.map((c, i) => ({ c, name: t.colourNames[i] }))]
  return (
    <Swatches items={items} current={current} size={size} label={(name) => t.colourFor(tag, name)} onPick={(c) => { s.setTagColor(tag, c); onPicked?.() }}
      preview={(hex) => <TagChip tag={tag} on={tone} size={13.5} colour={hex} maxWidth={100} />} />
  )
}

/** a row of colours to pick one from (`c` undefined = the default one, drawn as `fallback` or a grey "#"), a custom one
 *  when the current colour is none of them, and "+" for any other (CustomColour). Tags and day marks pick with it */
export function Swatches({ items, current, onPick, size = 24, label, preview, fallback }: {
  items: { c: string | undefined; name: string }[]; current: string | undefined; onPick: (c: string | undefined) => void; size?: number
  label: (name: string) => string; preview?: (hex: string) => ReactNode; /** what the default looks like (else a grey "#") */ fallback?: string
}) {
  const { t } = useT()
  const th = useTheme()
  const tone = useSheetTone()
  const winW = useWindowDimensions().width
  const [custom, setCustom] = useState(false)
  const isCustom = !!current && !items.some((x) => (x.c ?? "").toLowerCase() === current.toLowerCase())
  const all = [...items, ...(isCustom ? [{ c: current, name: t.colourCustom }] : [])]
  return (
    <View style={{ flexShrink: 1 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: winW < 380 ? 8 : 10, rowGap: 10 }}>
        {all.map(({ c, name }) => {
          const on = (c ?? "").toLowerCase() === (current ?? "").toLowerCase()
          const inner = on ? size - 10 : size - 6
          return (
            <Pressable key={c ?? "default"} onPress={() => { onPick(c); setCustom(false) }} hitSlop={4}
              accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label(name)} {...({ dataSet: { swatch: c ?? "default" } } as object)}
              style={[{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", borderWidth: on ? 1.5 : 0, borderColor: th.ink }, NO_RING]}>
              <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: c ?? fallback ?? tone.sub, alignItems: "center", justifyContent: "center" }}>
                {!c && !fallback && <Text style={inter(600, inner * 0.62, { color: tone.bg, lineHeight: inner })}>#</Text>}
              </View>
            </Pressable>
          )
        })}
        <Pressable onPress={() => setCustom((x) => !x)} hitSlop={4} accessibilityRole="button" accessibilityState={{ expanded: custom }} accessibilityLabel={t.colourMore} {...({ dataSet: { swatch: "more" } } as object)}
          style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderStyle: "dashed", borderColor: custom ? th.ink : tone.sub,
            alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Icon name="plus" size={size * 0.55} color={custom ? th.ink : tone.sub} />
        </Pressable>
      </View>
      {custom && (
        <CustomColour initial={current ?? items.find((x) => x.c)?.c ?? TAG_COLORS[0]} onCancel={() => setCustom(false)} preview={preview}
          onSave={(hex) => { onPick(hex); setCustom(false) }} />
      )}
    </View>
  )
}

const HUE_STOPS = Array.from({ length: 13 }, (_, i) => hslToHex(i * 30, 70, 55))
/** lightness / saturation steps for one hue, deep → pale (soft, like the palette) */
const STEPS: [number, number][] = [[38, 32], [40, 42], [38, 52], [45, 60], [55, 70], [60, 80]]

/** a compact JS picker (no native module): a hue strip (tap / drag), 6 shades of that hue, a #RRGGBB field (on the
 *  web also the browser's own colour input), a live preview, Cancel / Save. `onLive` = called for every change instead
 *  (then there is no Cancel / Save) */
export function CustomColour({ initial, onCancel, onSave, onLive, preview, steps = STEPS, strip = [40, 52] }: {
  initial: string; onCancel?: () => void; onSave?: (hex: string) => void; onLive?: (hex: string) => void; preview?: (hex: string) => ReactNode
  steps?: [number, number][]; /** saturation, lightness of a colour picked on the hue strip */ strip?: [number, number]
}) {
  const { t, font } = useT()
  const th = useTheme()
  const tone = useSheetTone()
  const [hue, setHue] = useState(() => hexToHsl(initial).h)
  const [hex, setHex] = useState(initial.toUpperCase())
  const [text, setText] = useState(initial.toUpperCase())
  const [stripW, setStripW] = useState(0)
  const valid = normalizeHex(text)
  const pickHue = (x: number) => {
    if (!stripW) return
    const h = Math.max(0, Math.min(359.9, (x / stripW) * 360))
    setHue(h)
    choose(hslToHex(h, ...strip))
  }
  const choose = (c: string) => { setHex(c); setText(c); onLive?.(c) }
  const btn = { height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: "center" } as const
  return (
    <Enter duration={200} dy={-4} layer={false} style={{ marginTop: 14, width: onLive ? 320 : 262, maxWidth: "100%" }}>
      {/* hue strip */}
      <View onLayout={(e) => setStripW(e.nativeEvent.layout.width)} accessibilityRole="adjustable" accessibilityLabel={t.hue}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => pickHue(e.nativeEvent.locationX)} onResponderMove={(e) => pickHue(e.nativeEvent.locationX)}
        style={[{ height: 18, borderRadius: 9, overflow: "hidden" }, Platform.OS === "web" ? ({ cursor: "pointer", touchAction: "none", userSelect: "none" } as object) : null]}>
        <LinearGradient pointerEvents="none" colors={HUE_STOPS as unknown as [string, string, ...string[]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
        {stripW > 0 && (
          <View pointerEvents="none" style={{ position: "absolute", top: 1, left: Math.max(1, Math.min(stripW - 17, (hue / 360) * stripW - 8)), width: 16, height: 16, borderRadius: 8,
            borderWidth: 2, borderColor: "#fff", backgroundColor: hslToHex(hue, 70, 55), boxShadow: "0px 1px 4px rgba(0,0,0,0.25)" }} />
        )}
      </View>
      {/* shades of that hue */}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        {steps.map(([sat, l]) => {
          const c = hslToHex(hue, sat, l)
          const on = c === hex
          return (
            <Pressable key={`${sat}-${l}`} onPress={() => choose(c)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={c}
              style={[{ flex: 1, height: 26, borderRadius: 13, backgroundColor: c, borderWidth: on ? 2 : 0, borderColor: onLive ? th.page : th.sheet, boxShadow: on ? `0px 0px 0px 1.5px ${th.ink}` : `0px 0px 0px 1px ${th.hair}` }, NO_RING]} />
          )
        })}
      </View>
      {/* hex + preview */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", height: 32, borderBottomWidth: 1.5, borderBottomColor: valid ? th.ink : th.danger, width: 92 }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: valid ?? "transparent", borderWidth: 1, borderColor: valid ? th.hair : th.danger, marginRight: 8 }} />
          <TextInput {...KEYBOARD} value={text} onChangeText={(v) => { setText(v); const n = normalizeHex(v); if (n) { setHex(n); setHue(hexToHsl(n).h); onLive?.(n) } }}
            autoCapitalize="characters" autoCorrect={false} maxLength={7} accessibilityLabel="#RRGGBB"
            style={[inter(500, 13, { color: valid ? th.ink : th.danger, flex: 1, paddingVertical: 0 }), { outlineStyle: "none", minWidth: 0 } as any]} />
        </View>
        {Platform.OS === "web" && createElement("input", {
          type: "color", value: hex.toLowerCase(), "aria-label": t.colourMore,
          onChange: (e: any) => { const n = normalizeHex(e.target.value); if (n) { choose(n); setHue(hexToHsl(n).h) } },
          style: { width: 28, height: 28, padding: 0, border: "none", borderRadius: 14, background: "none", cursor: "pointer", outline: "none" },
        })}
        <View style={{ marginLeft: "auto" }}>{preview?.(hex)}</View>
      </View>
      {!valid && <Text style={font(400, 11, { color: th.danger, marginTop: 6 })}>{t.hexInvalid}</Text>}
      {onSave && <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
        <Pressable onPress={onCancel} accessibilityRole="button" style={({ pressed }) => [btn, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(400, 14, { color: tone.sub })}>{t.cancel}</Text>
        </Pressable>
        <Pressable onPress={() => valid && onSave?.(valid)} disabled={!valid} accessibilityRole="button" accessibilityState={{ disabled: !valid }}
          style={({ pressed }) => [btn, { backgroundColor: th.ink, opacity: !valid ? 0.3 : pressed ? 0.7 : 1 }, NO_RING]}>
          <Text style={font(500, 14, { color: th.inverse.ink })}>{t.save}</Text>
        </Pressable>
      </View>}
    </Enter>
  )
}

/** a small panel near the tapped name: the tag and its swatches; picking closes it */
export function TagColorPopover({ tag, at, onClose }: { tag: string | null; at: { x: number; y: number } | null; onClose: () => void }) {
  const { width: W, height: H } = useWindowDimensions()
  const { t } = useT()
  const tone = useSheetTone()
  const w = 9 * 26 + 8 * 10 + 36 // default + 7 colours + "+" on one row (a custom swatch wraps)
  const left = Math.max(10, Math.min(W - w - 10, (at?.x ?? W / 2) - 24))
  // room for the custom picker under the swatches
  const top = Math.max(10, Math.min(H - 330, (at?.y ?? H / 3) + 16))
  return (
    <Popover open={!!tag} onClose={onClose} at={{ top, left }} width={w} origin="top left" pad={18}>
      {tag ? (
        <>
          <Text numberOfLines={1} style={cjk(400, 13, { color: tone.sub, marginBottom: 12 })}>{t.pickColour(tag)}</Text>
          <ColourSwatches tag={tag} size={26} onPicked={onClose} />
        </>
      ) : null}
    </Popover>
  )
}
