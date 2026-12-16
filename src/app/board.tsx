/** Board: one glass bubble per tag (size = notes), floating over the dark orb. Tap to review, shuffle to rearrange. */
import { router } from "expo-router"
import { Enter } from "../ui/Enter"
import { useEffect, useMemo, useState } from "react"
import { Pressable, Text, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated"
import { live, notesInRange, startOfDay, addDays, tagCounts } from "../lib/notes"
import { useT } from "../lib/lang"
import { useStore } from "../lib/store"
import { Orb } from "../ui/Background"
import { Glass } from "../ui/Glass"
import { Header, RoundButton, TitleBlock } from "../ui/Header"
import { usePhone } from "../ui/compact"
import { Screen } from "../ui/Screen"
import { titleColor, useTagColor } from "../ui/tagColor"
import { C, cjk, inter } from "../ui/theme"

type B = { tag: string; count: number; d: number; x: number; y: number }

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

/** biggest first, each on a spiral from the middle until it overlaps the others only a little */
export function pack(items: { tag: string; count: number }[], w: number, h: number, seed: number): B[] {
  if (!items.length || w <= 0) return []
  const max = Math.max(...items.map((i) => i.count))
  const big = Math.min(184, w * 0.47), small = Math.min(78, big * 0.45)
  const size = (c: number) => small + (big - small) * Math.pow(c / max, 0.8)
  // keep the bubbles to about half of the field
  const area = items.reduce((a, it) => a + (Math.PI / 4) * size(it.count) ** 2, 0)
  const shrink = Math.min(1, Math.sqrt((0.46 * w * h) / Math.max(1, area)))
  const r = rng(seed)
  const cx = w * 0.5, cy = h * 0.42
  // the dark orb's middle stays clear so it shows between the bubbles
  const placed: B[] = [{ tag: "", count: 0, d: 150, x: cx, y: cy }]
  for (const it of [...items].sort((a, b) => b.count - a.count)) {
    const d = size(it.count) * shrink
    const a0 = r() * Math.PI * 2
    let best: B | null = null
    // the first one sits off-centre so the dark orb shows behind it
    for (let k = 0; k < 1400 && !best; k++) {
      const a = a0 + k * 0.38, rad = 70 + k * 1.1
      const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad * 1.1
      if (x - d / 2 < 0 || x + d / 2 > w || y - d / 2 < 0 || y + d / 2 > h) continue
      const ok = placed.every((p) => Math.hypot(p.x - x, p.y - y) >= ((p.d + d) / 2) * 0.88)
      if (ok) best = { ...it, d, x, y }
    }
    placed.push(best ?? { ...it, d, x: d / 2 + r() * Math.max(1, w - d), y: d / 2 + r() * Math.max(1, h - d) })
  }
  return placed.slice(1)
}

function Bubble({ b, i }: { b: B; i: number }) {
  const { t } = useT()
  const c = useTagColor()(b.tag)
  const x = useSharedValue(b.x), y = useSharedValue(b.y), f = useSharedValue(0)
  useEffect(() => {
    x.value = withSpring(b.x, { damping: 14, stiffness: 90 })
    y.value = withSpring(b.y, { damping: 14, stiffness: 90 })
  }, [b.x, b.y, x, y])
  useEffect(() => {
    const dur = 2600 + (i % 4) * 450
    f.value = withRepeat(withSequence(withTiming(1, { duration: dur, easing: Easing.inOut(Easing.sin) }), withTiming(-1, { duration: dur, easing: Easing.inOut(Easing.sin) })), -1, true)
  }, [f, i])
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: x.value - b.d / 2 }, { translateY: y.value - b.d / 2 + f.value * 5 }] }))
  return (
    <Animated.View style={[{ position: "absolute", left: 0, top: 0 }, st]}>
      <Enter delay={i * 50} scale={0.85} duration={260}>
        <Pressable onPress={() => router.push({ pathname: "/review/[tag]", params: { tag: b.tag } })} accessibilityLabel={t.bubble(b.tag, b.count)}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}>
          <Glass radius={b.d / 2} style={{ width: b.d, height: b.d, alignItems: "center", justifyContent: "center" }}>
            <Text style={inter(200, Math.max(22, b.d / 3.6), { color: C.text, lineHeight: Math.max(22, b.d / 3.6) * 1.05 })}>{b.count}</Text>
            <Text numberOfLines={1} style={cjk(600, b.d > 100 ? 12 : 10.5, { color: titleColor(c), marginTop: 5, maxWidth: b.d - 18 })}>{b.tag}</Text>
          </Glass>
        </Pressable>
      </Enter>
    </Animated.View>
  )
}

export default function Board() {
  const s = useStore()
  const { t } = useT()
  const [seed, setSeed] = useState(3)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const today = startOfDay(Date.now())
  const { label, tags } = useMemo(() => {
    const hidden = new Set(Object.values(s.tags).filter((t) => t.state === "archived").map((t) => t.name))
    const week = tagCounts(notesInRange(s.notes, addDays(today, -6), addDays(today, 1))).filter((t) => !hidden.has(t.tag.toLowerCase()))
    if (week.length) return { label: t.last7, tags: week }
    return { label: t.allTime, tags: tagCounts(live(s.notes)).filter((t) => !hidden.has(t.tag.toLowerCase())) }
  }, [s.notes, s.tags, today, t])
  const compact = usePhone()
  const shown = tags.slice(0, 12)
  const bubbles = useMemo(() => pack(shown, size.w, size.h, seed), [shown, size, seed]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen>
      <Header section="board" title={t.tags(tags.length)} right={<RoundButton icon="shuffle" label={t.shuffle} onPress={() => setSeed((x) => x + 1)} />} />
      <TitleBlock small={label} big={t.tags(tags.length)} />
      <View style={{ flex: 1, marginHorizontal: compact ? 14 : 18, marginTop: compact ? 8 : -40, marginBottom: compact ? 16 : 40 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.w > 0 && (
          <View pointerEvents="none" style={{ position: "absolute", left: size.w / 2 - 105, top: size.h * 0.42 - 105 }}>
            <Orb dark size={210} />
          </View>
        )}
        {bubbles.map((b, i) => <Bubble key={b.tag} b={b} i={i} />)}
        {tags.length === 0 && (
          <Glass radius={26} style={{ marginTop: 120, padding: 22 }}>
            <Text style={cjk(300, 14.5, { color: C.sub, lineHeight: 22 })}>{t.boardEmpty}</Text>
          </Glass>
        )}
      </View>
    </Screen>
  )
}
