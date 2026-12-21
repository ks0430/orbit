/** picking a tag's colour: grey / default (clears the stored colour) + the 7 palette colours + a custom one. The swatch
 *  row is shared by the tag page and the small popover opened from a tag's name (Tags view) or the filter. The custom
 *  editor (a square + hue bar) is also the Appearance page's picker for the page and the bubbles. */
import { LinearGradient } from "expo-linear-gradient"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, TextInput, useWindowDimensions, View, type LayoutChangeEvent } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import { hexToHsv, hsvToHex, normalizeHex } from "../lib/colour"
import { useT } from "../lib/lang"
import { addRecentColour, useRecentColours } from "../lib/recentColours"
import { TAG_COLORS } from "../lib/notes"
import { useStore } from "../lib/store"
import { Enter } from "./Enter"
import { Icon } from "./Icon"
import { Popover, useSheetTone } from "./Sheet"
import { TagChip } from "./TagChip"
import { useTagColor } from "./tagColor"
import { useTheme } from "./ThemeProvider"
import { KEYBOARD } from "../lib/keyboard"
import { cjk, inter, NO_RING } from "./theme"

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

const HUE_STOPS = Array.from({ length: 13 }, (_, i) => hsvToHex(i * 30, 100, 100)) as unknown as [string, string, ...string[]]
const KNOB = 20
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

/** a drag area (touch, pen and mouse on every platform, via gesture-handler): `at` gets the point (0–1 across, 0–1 down)
 *  on the first touch (a tap jumps) and as it moves, even outside; `done` when it lets go. Over a scroll view the drag
 *  wins: it takes the touch at once */
function useDrag(at: (fx: number, fy: number) => void, done: () => void) {
  const size = useRef({ w: 0, h: 0 })
  const cb = useRef({ at, done })
  cb.current = { at, done }
  const gesture = useMemo(() => {
    const go = (x: number, y: number) => { const { w, h } = size.current; if (w && h) cb.current.at(clamp(x / w, 0, 1), clamp(y / h, 0, 1)) }
    return Gesture.Pan().minDistance(0).shouldCancelWhenOutside(false).runOnJS(true)
      .onBegin((e) => go(e.x, e.y))
      .onUpdate((e) => go(e.x, e.y))
      .onFinalize(() => cb.current.done())
  }, [])
  const onLayout = (e: LayoutChangeEvent) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height } }
  return { gesture, onLayout }
}

/** the round handle on the square and the hue bar: a white ring, filled with the colour under it */
function Knob({ left, top, fill }: { left: number; top: number; fill: string }) {
  return <View pointerEvents="none" {...({ dataSet: { knob: "1" } } as object)} style={{ position: "absolute", left: left - KNOB / 2, top: top - KNOB / 2, width: KNOB, height: KNOB, borderRadius: KNOB / 2,
    borderWidth: 2.5, borderColor: "#fff", backgroundColor: fill, boxShadow: "0px 1px 4px rgba(0,0,0,0.35), 0px 0px 0px 0.5px rgba(0,0,0,0.25)" }} />
}

/** the custom colour picker (pure JS, no native module of its own): a saturation / brightness square (across: white →
 *  the pure hue, down: bright → black) and a hue bar under it, both dragged or tapped; the #RRGGBB field (typing moves
 *  the knobs) with H · S · B; and the last custom colours (lib/recentColours). `onLive` = called for every change
 *  (Appearance: the page and the bubbles follow the finger; no Cancel / Save), else `onSave` / `onCancel` */
export function CustomColour({ initial, onCancel, onSave, onLive, preview }: {
  initial: string; onCancel?: () => void; onSave?: (hex: string) => void; onLive?: (hex: string) => void; preview?: (hex: string) => ReactNode
}) {
  const { t, font } = useT()
  const th = useTheme()
  const tone = useSheetTone()
  const recent = useRecentColours()
  const [hsv, setHsv] = useState(() => hexToHsv(normalizeHex(initial) ?? "#5B7BE8"))
  const [text, setText] = useState(() => (normalizeHex(initial) ?? initial).toUpperCase())
  const [sq, setSq] = useState({ w: 0, h: 0 })
  const [barW, setBarW] = useState(0)
  const hex = hsvToHex(hsv.h, hsv.s, hsv.v)
  const valid = normalizeHex(text)
  const hsvRef = useRef(hsv)
  hsvRef.current = hsv
  const hexRef = useRef(hex)
  hexRef.current = hex
  // the colours this picker sent out lately (they come back as `initial`), and the entry it added to the recent ones
  // (updated as the colour is adjusted, not added again)
  const sent = useRef<string[]>([normalizeHex(initial) ?? ""])
  const latest = useRef("")
  const mine = useRef<string | undefined>(undefined)
  // a new colour from outside (a preset tapped above): the knobs follow it
  useEffect(() => {
    const n = normalizeHex(initial)
    if (!n || sent.current.includes(n)) return
    sent.current = [n]
    mine.current = undefined
    setHsv((o) => keepHue(n, o.h))
    setText(n)
  }, [initial])
  // live: at most once a frame (a drag moves faster than the page redraws)
  const frame = useRef<number | null>(null)
  const live = (c: string) => {
    if (!onLive) return
    latest.current = c
    if (frame.current != null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      sent.current = [latest.current, ...sent.current.filter((x) => x !== latest.current)].slice(0, 12)
      onLive(latest.current)
    })
  }
  useEffect(() => () => { if (frame.current != null) cancelAnimationFrame(frame.current) }, [])
  const remember = (c: string) => { if (!onLive) return; addRecentColour(c, mine.current); mine.current = c }
  const set = (n: { h: number; s: number; v: number }) => { setHsv(n); const c = hsvToHex(n.h, n.s, n.v); setText(c); live(c) }

  const square = useDrag((fx, fy) => set({ h: hsvRef.current.h, s: fx * 100, v: (1 - fy) * 100 }), () => remember(hexRef.current))
  const bar = useDrag((fx) => set({ ...hsvRef.current, h: Math.min(fx * 360, 359.9) }), () => remember(hexRef.current))
  const pick = (c: string) => { setHsv((o) => keepHue(c, o.h)); setText(c); live(c) }

  const H = onSave ? 128 : 150
  const web = Platform.OS === "web"
  const grab = web ? ({ cursor: "crosshair", userSelect: "none" } as object) : null
  const btn = { height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: "center" } as const
  const shown = recent.filter((c) => c !== hex)
  return (
    <Enter duration={200} dy={-4} layer={false} style={{ marginTop: 14, width: "100%", maxWidth: onLive ? 460 : 320 }}>
      {/* saturation across, brightness down */}
      <GestureDetector gesture={square.gesture} touchAction="none">
        <View {...({ dataSet: { picker: "square" } } as object)} accessibilityRole="adjustable" accessibilityLabel={t.satBright}
          onLayout={(e) => { square.onLayout(e); setSq({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }) }}
          style={[{ height: H, borderRadius: 14, boxShadow: `0px 0px 0px 1px ${th.hair}` }, grab]}>
          <View pointerEvents="none" style={{ flex: 1, borderRadius: 14, overflow: "hidden" }}>
            <LinearGradient colors={["#FFFFFF", hsvToHex(hsv.h, 100, 100)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
            <LinearGradient colors={["rgba(0,0,0,0)", "#000000"]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
          </View>
          {sq.w > 0 && <Knob left={(hsv.s / 100) * sq.w} top={(1 - hsv.v / 100) * sq.h} fill={hex} />}
        </View>
      </GestureDetector>
      {/* the hue bar */}
      <GestureDetector gesture={bar.gesture} touchAction="none">
        <View {...({ dataSet: { picker: "hue" } } as object)} accessibilityRole="adjustable" accessibilityLabel={t.hue}
          onLayout={(e) => { bar.onLayout(e); setBarW(e.nativeEvent.layout.width) }}
          style={[{ height: 22, marginTop: 14, borderRadius: 11 }, web ? ({ cursor: "pointer", userSelect: "none" } as object) : null]}>
          <LinearGradient pointerEvents="none" colors={HUE_STOPS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, borderRadius: 11 }} />
          {barW > 0 && <Knob left={clamp((hsv.h / 360) * barW, KNOB / 2 - 2, barW - KNOB / 2 + 2)} top={11} fill={hsvToHex(hsv.h, 100, 100)} />}
        </View>
      </GestureDetector>
      {/* the colour, its #RRGGBB (typing moves the knobs), H · S · B */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 }}>
        <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: valid ?? "transparent", boxShadow: `0px 0px 0px 1px ${valid ? th.hair : th.danger}` }} />
        <View style={{ flexShrink: 1, width: 132, height: 32, justifyContent: "center", borderBottomWidth: 1.5, borderBottomColor: valid ? th.ink : th.danger }}>
          <TextInput {...KEYBOARD} value={text} onChangeText={(v) => {
            setText(v)
            const n = normalizeHex(v)
            if (n) { setHsv((o) => keepHue(n, o.h)); live(n); remember(n) }
          }}
            autoCapitalize="characters" autoCorrect={false} maxLength={7} accessibilityLabel="#RRGGBB"
            style={[inter(500, 15, { color: valid ? th.ink : th.danger, paddingVertical: 0 }), { outlineStyle: "none", minWidth: 0 } as any]} />
        </View>
        <Text numberOfLines={1} {...({ dataSet: { hsb: "1" } } as object)} style={inter(400, 12, { color: tone.sub, marginLeft: "auto", flexShrink: 0 })}>
          {`H ${Math.round(hsv.h) % 360} · S ${Math.round(hsv.s)} · B ${Math.round(hsv.v)}`}
        </Text>
      </View>
      {!valid && <Text style={font(400, 11, { color: th.danger, marginTop: 6 })}>{t.hexInvalid}</Text>}
      {/* the last custom colours */}
      {shown.length > 0 && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 }}>
          <Text style={font(400, 12.5, { color: tone.sub, marginRight: 2 })}>{t.recent}</Text>
          {shown.map((c) => (
            <Pressable key={c} onPress={() => { pick(c); if (onLive) mine.current = undefined }} hitSlop={4} accessibilityRole="button" accessibilityLabel={t.recentColour(c)}
              {...({ dataSet: { recent: c } } as object)}
              style={({ pressed }) => [{ width: 24, height: 24, borderRadius: 12, backgroundColor: c, opacity: pressed ? 0.6 : 1, boxShadow: `0px 0px 0px 1px ${th.hair}` }, NO_RING]} />
          ))}
        </View>
      )}
      {onSave && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <View style={{ marginRight: "auto", flexShrink: 1 }}>{preview?.(valid ?? hex)}</View>
        <Pressable onPress={onCancel} accessibilityRole="button" style={({ pressed }) => [btn, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(400, 14, { color: tone.sub })}>{t.cancel}</Text>
        </Pressable>
        <Pressable onPress={() => { if (valid) { addRecentColour(valid); onSave?.(valid) } }} disabled={!valid} accessibilityRole="button" accessibilityState={{ disabled: !valid }}
          style={({ pressed }) => [btn, { backgroundColor: th.ink, opacity: !valid ? 0.3 : pressed ? 0.7 : 1 }, NO_RING]}>
          <Text style={font(500, 14, { color: th.inverse.ink })}>{t.save}</Text>
        </Pressable>
      </View>}
    </Enter>
  )
}

/** a hex as HSV; a grey or black has no hue of its own, so it keeps the one the bar is on */
function keepHue(hex: string, h: number) {
  const x = hexToHsv(hex)
  return x.s === 0 || x.v === 0 ? { ...x, h } : x
}

/** a small panel near the tapped name: the tag and its swatches; picking closes it */
export function TagColorPopover({ tag, at, onClose }: { tag: string | null; at: { x: number; y: number } | null; onClose: () => void }) {
  const { width: W, height: H } = useWindowDimensions()
  const { t } = useT()
  const tone = useSheetTone()
  const w = 9 * 26 + 8 * 10 + 36 // default + 7 colours + "+" on one row (a custom swatch wraps)
  const left = Math.max(10, Math.min(W - w - 10, (at?.x ?? W / 2) - 24))
  // room for the custom picker under the swatches
  const top = Math.max(10, Math.min(H - 430, (at?.y ?? H / 3) + 16))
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
