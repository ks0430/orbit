/** picking a tag's colour: "white / default" (clears the stored colour) + the 7 palette colours. The swatch row is
 *  shared by the tag review page and the small popover opened from a colour dot (Tags cards, the filter menu). */
import { LinearGradient } from "expo-linear-gradient"
import { createElement, useState } from "react"
import { Modal, Platform, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native"
import { hexToHsl, hslToHex, normalizeHex } from "../lib/colour"
import { useT } from "../lib/lang"
import { TAG_COLORS } from "../lib/notes"
import { useStore } from "../lib/store"
import { Enter } from "./Enter"
import { Glass } from "./Glass"
import { Icon } from "./Icon"
import { chipColors, useTagColor } from "./tagColor"
import { C, cjk, inter } from "./theme"

const NO_RING = Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null

export function ColourSwatches({ tag, onPicked, size = 24 }: { tag: string; onPicked?: () => void; size?: number }) {
  const s = useStore()
  const { t } = useT()
  const current = useTagColor()(tag)
  const [custom, setCustom] = useState(false)
  const isCustom = !!current && !TAG_COLORS.some((c) => c.toLowerCase() === current.toLowerCase())
  const items: { c: string | undefined; name: string }[] = [
    { c: undefined, name: t.colourDefault }, ...TAG_COLORS.map((c, i) => ({ c, name: t.colourNames[i] })),
    ...(isCustom ? [{ c: current, name: t.colourCustom }] : []),
  ]
  return (
    <View style={{ flexShrink: 1 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {items.map(({ c, name }) => {
          const on = (c ?? "").toLowerCase() === (current ?? "").toLowerCase()
          const inner = on ? size - 10 : size - 6
          return (
            <Pressable key={c ?? "default"} onPress={() => { s.setTagColor(tag, c); setCustom(false); onPicked?.() }} hitSlop={4}
              accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.colourFor(tag, name)}
              style={[{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", borderWidth: on ? 2 : 0, borderColor: c ?? "#9aa0aa" }, NO_RING]}>
              <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: c ?? "#fff", alignItems: "center", justifyContent: "center",
                ...(c ? {} : { boxShadow: "inset 0px 0px 0px 1px rgba(28,31,36,0.16)" }) }}>
                {!c && on && <Icon name="check" size={9} color={C.sub} sw={1.8} />}
              </View>
            </Pressable>
          )
        })}
        <Pressable onPress={() => setCustom((x) => !x)} hitSlop={4} accessibilityRole="button" accessibilityState={{ expanded: custom }} accessibilityLabel={t.colourMore}
          style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderStyle: "dashed", borderColor: custom ? C.text : "#9aa0aa",
            alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={inter(400, size * 0.62, { color: custom ? C.text : C.sub, lineHeight: size * 0.7, marginTop: -1 })}>+</Text>
        </Pressable>
      </View>
      {custom && (
        <CustomColour tag={tag} initial={current ?? TAG_COLORS[0]} onCancel={() => setCustom(false)}
          onSave={(hex) => { s.setTagColor(tag, hex); setCustom(false); onPicked?.() }} />
      )}
    </View>
  )
}

const HUE_STOPS = Array.from({ length: 13 }, (_, i) => hslToHex(i * 30, 70, 55))
/** lightness / saturation steps for one hue, deep → pale (soft, like the palette) */
const STEPS: [number, number][] = [[38, 32], [40, 42], [38, 52], [45, 60], [55, 70], [60, 80]]

/** a compact JS picker (no native module): a hue strip (tap / drag), 6 shades of that hue, a #RRGGBB field (on the
 *  web also the browser's own colour input), a live preview chip on light and dark, Cancel / Save */
function CustomColour({ tag, initial, onCancel, onSave }: { tag: string; initial: string; onCancel: () => void; onSave: (hex: string) => void }) {
  const { t, font } = useT()
  const [hue, setHue] = useState(() => hexToHsl(initial).h)
  const [hex, setHex] = useState(initial.toUpperCase())
  const [text, setText] = useState(initial.toUpperCase())
  const [stripW, setStripW] = useState(0)
  const valid = normalizeHex(text)
  const pickHue = (x: number) => {
    if (!stripW) return
    const h = Math.max(0, Math.min(359.9, (x / stripW) * 360))
    setHue(h)
    const c = hslToHex(h, 40, 52)
    setHex(c); setText(c)
  }
  const choose = (c: string) => { setHex(c); setText(c) }
  const light = chipColors(hex, "light"), dark = chipColors(hex, "dark")
  const btn = { height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: "center" } as const
  return (
    <Enter duration={200} dy={-4} layer={false} style={{ marginTop: 14, width: 262, maxWidth: "100%" }}>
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
        {STEPS.map(([sat, l]) => {
          const c = hslToHex(hue, sat, l)
          const on = c === hex
          return (
            <Pressable key={`${sat}-${l}`} onPress={() => choose(c)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={c}
              style={[{ flex: 1, height: 26, borderRadius: 13, backgroundColor: c, borderWidth: on ? 2 : 0, borderColor: "#fff", boxShadow: on ? "0px 0px 0px 1.5px " + c : undefined }, NO_RING]} />
          )
        })}
      </View>
      {/* hex + preview */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", height: 32, paddingHorizontal: 10, borderRadius: 16, backgroundColor: "rgba(28,31,36,0.05)", width: 104 }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: valid ?? "transparent", borderWidth: valid ? 0 : 1, borderColor: "#c0444f", marginRight: 6 }} />
          <TextInput value={text} onChangeText={(v) => { setText(v); const n = normalizeHex(v); if (n) { setHex(n); setHue(hexToHsl(n).h) } }}
            autoCapitalize="characters" autoCorrect={false} maxLength={7} accessibilityLabel="#RRGGBB"
            style={[inter(500, 12.5, { color: valid ? C.text : "#c0444f", flex: 1, paddingVertical: 0 }), { outlineStyle: "none", minWidth: 0 } as any]} />
        </View>
        {Platform.OS === "web" && createElement("input", {
          type: "color", value: hex.toLowerCase(), "aria-label": t.colourMore,
          onChange: (e: any) => { const n = normalizeHex(e.target.value); if (n) { choose(n); setHue(hexToHsl(n).h) } },
          style: { width: 28, height: 28, padding: 0, border: "none", borderRadius: 14, background: "none", cursor: "pointer", outline: "none" },
        })}
        <View style={{ flexDirection: "row", gap: 6, marginLeft: "auto" }}>
          <View style={{ height: 24, paddingHorizontal: 10, borderRadius: 12, backgroundColor: light.bg, justifyContent: "center" }}>
            <Text numberOfLines={1} style={cjk(500, 11.5, { color: light.fg, maxWidth: 70 })}>{tag}</Text>
          </View>
          <View style={{ height: 24, paddingHorizontal: 10, borderRadius: 12, backgroundColor: C.ink, justifyContent: "center" }}>
            <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 12, backgroundColor: dark.bg }} />
            <Text numberOfLines={1} style={cjk(500, 11.5, { color: dark.fg, maxWidth: 70 })}>{tag}</Text>
          </View>
        </View>
      </View>
      {!valid && <Text style={font(400, 11, { color: "#c0444f", marginTop: 6 })}>{t.hexInvalid}</Text>}
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
        <Pressable onPress={onCancel} accessibilityRole="button" style={({ pressed }) => [btn, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(500, 13, { color: C.sub })}>{t.cancel}</Text>
        </Pressable>
        <Pressable onPress={() => valid && onSave(valid)} disabled={!valid} accessibilityRole="button" accessibilityState={{ disabled: !valid }}
          style={({ pressed }) => [btn, { backgroundColor: C.ink, opacity: !valid ? 0.3 : pressed ? 0.7 : 1 }, NO_RING]}>
          <Text style={font(600, 13, { color: "#fff" })}>{t.save}</Text>
        </Pressable>
      </View>
    </Enter>
  )
}

/** a small popover near the tapped dot: the tag's name and the 8 swatches; picking closes it */
export function TagColorPopover({ tag, at, onClose }: { tag: string | null; at: { x: number; y: number } | null; onClose: () => void }) {
  const { width: W, height: H } = useWindowDimensions()
  const { t } = useT()
  const w = 9 * 26 + 8 * 10 + 32 // default + 7 colours + "+" on one row (a custom swatch wraps)
  const left = Math.max(10, Math.min(W - w - 10, (at?.x ?? W / 2) - 24))
  // room for the custom picker under the swatches
  const top = Math.max(10, Math.min(H - 330, (at?.y ?? H / 3) + 14))
  return (
    <Modal visible={!!tag} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={[{ flex: 1 }, NO_RING]} onPress={onClose} accessibilityLabel={t.close}>
        <Enter duration={140} style={{ flex: 1, backgroundColor: "rgba(20,22,26,0.08)" }} />
      </Pressable>
      {tag && (
        <Enter scale={0.96} dy={-6} duration={200} style={{ position: "absolute", top, left, width: w, transformOrigin: "top left" }}>
          <Glass radius={20} style={{ paddingVertical: 12, paddingHorizontal: 16, backgroundColor: "rgba(248,249,251,0.98)" }}>
            <Text numberOfLines={1} style={cjk(500, 12.5, { color: C.sub, marginBottom: 10 })}>{t.pickColour(tag)}</Text>
            <ColourSwatches tag={tag} size={26} onPicked={onClose} />
          </Glass>
        </Enter>
      )}
    </Modal>
  )
}
