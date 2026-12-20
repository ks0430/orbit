/** Board: one bubble per tag (size = notes), floating over the theme's element. Tap to read the tag, shuffle to rearrange. */
import { BlurView } from "expo-blur"
import { router } from "expo-router"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Platform, Pressable, StyleSheet, Text, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated"
import { useT } from "../lib/lang"
import { addDays, live, notesInRange, startOfDay, tagCounts } from "../lib/notes"
import { upTo } from "../lib/plan"
import { useStore } from "../lib/store"
import { alpha, mix, tagOn } from "../lib/themes"
import { useDims } from "../ui/compact"
import { ElementAt } from "../ui/Element"
import { Enter, GLIDE, pageFrom } from "../ui/Enter"
import { Glass, LIVE_BLUR } from "../ui/Glass"
import { Bar, Hero, IconButton, PageRow } from "../ui/Header"
import { Orb } from "../ui/Orb"
import { Screen } from "../ui/Screen"
import { useTagColor } from "../ui/tagColor"
import { useOnBox, useTheme } from "../ui/ThemeProvider"
import { cjk, EDGE, inter, NO_RING } from "../ui/theme"

type B = { tag: string; count: number; d: number; x: number; y: number }

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

/** biggest first, each on a spiral from the middle until it overlaps the others only a little */
export function pack(items: { tag: string; count: number }[], w: number, h: number, seed: number, core = 150, stretch = 1): B[] {
  if (!items.length || w <= 0) return []
  const max = Math.max(...items.map((i) => i.count))
  const big = Math.min(184, w * 0.47), small = Math.min(78, big * 0.45)
  const size = (c: number) => small + (big - small) * Math.pow(c / max, 0.8)
  // keep the bubbles to about half of the field
  const area = items.reduce((a, it) => a + (Math.PI / 4) * size(it.count) ** 2, 0)
  const shrink = Math.min(1, Math.sqrt((0.46 * w * h) / Math.max(1, area)))
  const r = rng(seed)
  const cx = w * 0.5, cy = h * 0.42
  // the element's middle stays clear so it shows between the bubbles
  const placed: B[] = [{ tag: "", count: 0, d: core, x: cx, y: cy }]
  for (const it of [...items].sort((a, b) => b.count - a.count)) {
    const d = size(it.count) * shrink
    const a0 = r() * Math.PI * 2
    let best: B | null = null
    for (let k = 0; k < 1400 && !best; k++) {
      const a = a0 + k * 0.38, rad = 70 + k * 1.1
      const x = cx + Math.cos(a) * rad * stretch, y = cy + Math.sin(a) * rad * 1.1
      if (x - d / 2 < 0 || x + d / 2 > w || y - d / 2 < 0 || y + d / 2 > h) continue
      const ok = placed.every((p) => Math.hypot(p.x - x, p.y - y) >= ((p.d + d) / 2) * 0.88)
      if (ok) best = { ...it, d, x, y }
    }
    placed.push(best ?? { ...it, d, x: d / 2 + r() * Math.max(1, w - d), y: d / 2 + r() * Math.max(1, h - d) })
  }
  return placed.slice(1)
}

/** frosted over the element. A live blur on the web and iOS (only these few bubbles have one); Android's is weak, so its
 *  bubbles are nearly opaque */
function Frost({ d, children }: { d: number; children: ReactNode }) {
  const t = useOnBox()
  const size = { width: d, height: d, borderRadius: d / 2, alignItems: "center", justifyContent: "center" } as const
  if (t.surface === "glass") return <Glass dark={t.dark} radius={d / 2} style={size}>{children}</Glass>
  const blur = Platform.OS === "web" || LIVE_BLUR
  const bg = t.dark ? alpha(mix(t.page, "#A0A4C8", 0.16), blur ? 0.55 : 0.94) : alpha("#FFFFFF", blur ? 0.74 : 0.95)
  return (
    <View style={[size, {
      boxShadow: t.dark ? undefined : "0px 0px 0px 0.5px rgba(16,17,20,0.10), 0px 14px 34px rgba(16,17,20,0.09)",
      ...(Platform.OS === "web" ? ({ backgroundColor: bg, backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)" } as object) : {}),
    }]}>
      {Platform.OS !== "web" && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: d / 2, overflow: "hidden" }]}>
          {LIVE_BLUR && <BlurView intensity={34} tint={t.dark ? "dark" : "light"} style={StyleSheet.absoluteFill} />}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]} />
        </View>
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: d / 2, borderWidth: 1, borderColor: t.dark ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.95)" }]} />
      {children}
    </View>
  )
}

function Bubble({ b, i }: { b: B; i: number }) {
  const { t } = useT()
  const th = useOnBox() // Classic: the bubbles are boxes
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
  const n = Math.max(22, b.d / (th.classic ? 3.6 : 3.1))
  // the words sit on the frosted bubble: measure their contrast against that, not the page
  const tone = th.classic?.own ? { bg: th.bg, sub: th.ink } : { bg: th.dark ? "#2A2B33" : "#F4F4F6", sub: th.dark ? "#B4B6C0" : th.ink }
  return (
    <Animated.View style={[{ position: "absolute", left: 0, top: 0 }, st]}>
      {/* no GPU layer hint here: it would cut the blur off from the element behind */}
      <Enter delay={i * 50} scale={0.85} duration={260} layer={false}>
        <Pressable onPress={() => router.push({ pathname: "/review/[tag]", params: { tag: b.tag } })} accessibilityRole="button" accessibilityLabel={t.bubble(b.tag, b.count)}
          style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.95 : 1 }] }, NO_RING]}>
          <Frost d={b.d}>
            <Text style={inter(th.classic ? 200 : 300, n, { color: th.ink, lineHeight: n * 1.05, letterSpacing: -0.04 * n })}>{b.count}</Text>
            <Text numberOfLines={1} style={cjk(th.classic ? 600 : 500, (b.d > 100 ? 14 : 12.5) - (th.classic ? 1.5 : 0), { color: tagOn(c, tone), marginTop: 3, maxWidth: b.d - 16 })}>{b.tag}</Text>
          </Frost>
        </Pressable>
      </Enter>
    </Animated.View>
  )
}

export default function Board() {
  const s = useStore()
  const { t } = useT()
  const th = useTheme()
  const { w, phone, short } = useDims()
  const [seed, setSeed] = useState(3)
  // web: from Notes (to the left in the title row) the bubbles' field glides in from the right, from Recap from the left
  const [from] = useState(() => (Platform.OS === "web" ? pageFrom("board") : 0))
  const [size, setSize] = useState({ w: 0, h: 0 })
  const today = startOfDay(Date.now())
  const { label, tags } = useMemo(() => {
    const hidden = new Set(Object.values(s.tags).filter((t) => t.state === "archived").map((t) => t.name))
    const week = tagCounts(notesInRange(s.notes, addDays(today, -6), addDays(today, 1))).filter((t) => !hidden.has(t.tag.toLowerCase()))
    if (week.length) return { label: t.last7, tags: week }
    // what was written so far: the notes planned for days to come are not part of it
    return { label: t.allTime, tags: tagCounts(upTo(live(s.notes), today)).filter((t) => !hidden.has(t.tag.toLowerCase())) }
  }, [s.notes, s.tags, today, t])
  const shown = tags.slice(0, 12)
  const k = phone ? 1.96 * Math.min(1.15, w / 340) : Math.min(2.8, size.h / 230)
  const bubbles = useMemo(() => pack(shown, size.w, size.h, seed, phone && !th.classic ? 172 : th.classic ? 150 : 256, phone ? 1 : 1.3), [shown, size, seed, phone, th.classic]) // eslint-disable-line react-hooks/exhaustive-deps
  const sub = tags.length ? `${t.tags(tags.length)} · ${label}` : t.tags(0)
  const shuffle = tags.length > 0 && <IconButton icon="shuffle" label={t.shuffle} onPress={() => setSeed((x) => x + 1)} />

  return (
    <Screen balls="board" still={!!from}>
      {phone ? (
        <>
          <Bar label={t.menuItems.board} right={shuffle} />
          <View style={{ paddingHorizontal: EDGE }}><Hero title={t.menuItems.board} sub={sub} element={false} h={short ? 72 : 96} /></View>
        </>
      ) : <PageRow page="board" big={t.menuItems.board} small={sub} right={shuffle} />}
      <Enter dx={from * GLIDE.dx} duration={from ? GLIDE.ms : 160} layer={false} hook="content" style={{ flex: 1 }}>
      <View style={{ flex: 1, marginHorizontal: phone ? 6 : EDGE, marginBottom: phone ? 14 : 30 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.w > 0 && <ElementAt cx={size.w / 2} cy={size.h * 0.42} k={k} />}
        {size.w > 0 && th.classic?.orbs && <View pointerEvents="none" style={{ position: "absolute", left: size.w / 2 - 105, top: size.h * 0.42 - 105 }}><Orb dark size={210} /></View>}
        {bubbles.map((b, i) => <Bubble key={b.tag} b={b} i={i} />)}
        {tags.length === 0 && size.h > 0 && (
          <View style={{ position: "absolute", left: EDGE - 6, right: EDGE - 6, bottom: 24, alignItems: "center" }}>
            <Text style={cjk(400, 15.5, { color: th.sub, lineHeight: 24, textAlign: "center", maxWidth: 340 })}>{t.boardEmpty}</Text>
          </View>
        )}
      </View>
      </Enter>
    </Screen>
  )
}
