/** Recap: one big number, a thin bar per day, the top tags. Tap a bar for its day, tap again (or the line under the
 *  chart) to read it. */
import * as Clipboard from "expo-clipboard"
import { LinearGradient } from "expo-linear-gradient"
import { router, useLocalSearchParams } from "expo-router"
import { useMemo, useState, type ReactNode } from "react"
import { Platform, Pressable, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { addDays, dailySeries, dayKey, monthRange, notesInRange, startOfDay, tagCounts, weekRange } from "../lib/notes"
import { useStore } from "../lib/store"
import { ACCENT, mix } from "../lib/themes"
import { openOver, openPage } from "../lib/webHistory"
import { Backdrop } from "../ui/Backdrop"
import { useDims } from "../ui/compact"
import { Enter, GLIDE, pageFrom } from "../ui/Enter"
import { Panel, Surface } from "../ui/Glass"
import { Bar, Hero, IconButton, PageRow, Tabs } from "../ui/Header"
import { Icon } from "../ui/Icon"
import { COLUMN_MAX, Screen } from "../ui/Screen"
import { tagTitle, useTagColor } from "../ui/tagColor"
import { useOnBox, useTheme } from "../ui/ThemeProvider"
import { useToast } from "../ui/Toast"
import { cjk, EDGE, inter, NO_RING, small } from "../ui/theme"

export default function Recap() {
  const s = useStore()
  const toast = useToast()
  const { t: tr, lang, font } = useT()
  const th = useTheme(), box = useOnBox() // `box`: for what stands on a Surface (Classic: a box)
  const { w, phone, short, aside } = useDims()
  const bottom = useSafeAreaInsets().bottom
  // web: from Notes or Board (to its left in the title row) the page glides in from the right; the top bar stays put
  const [side] = useState(() => (Platform.OS === "web" ? pageFrom("recap") : 0))
  const glide = (c: ReactNode) => <Enter dx={side * GLIDE.dx} duration={side ? GLIDE.ms : 160} layer={false} hook="content" style={{ flex: 1 }}>{c}</Enter>
  const WD = dates.letters(lang)
  const [scope, setScope] = useState<"week" | "month">(useLocalSearchParams<{ scope?: string }>().scope === "month" ? "month" : "week")
  const [pick, setPick] = useState<number | null>(null)
  const today = startOfDay(Date.now())
  const [from, to] = scope === "week" ? weekRange(today) : monthRange(today)
  // up to the end of today: what is planned for the rest of the month has not happened yet
  const notes = useMemo(() => notesInRange(s.notes, from, Math.min(to, addDays(today, 1))), [s.notes, from, to, today])
  const series = useMemo(() => dailySeries(s.notes, from, Math.min(to, addDays(today, 1))), [s.notes, from, to, today])
  const top = tagCounts(notes).slice(0, 3)
  const colorOf = useTagColor()
  const label = scope === "week" ? dates.range(lang, from, today) : dates.monthYear(lang, today)
  const title = scope === "week" ? tr.thisWeek : tr.thisMonth

  const max = Math.max(1, ...series.map((p) => p.count))
  const peak = series.reduce((b, p, i) => (p.count > series[b].count ? i : b), 0)
  const sel = pick ?? (notes.length ? peak : -1)
  const picked = pick != null ? series[pick] : null
  const read = (day: number) => openPage(`/?date=${dayKey(day)}&view=list&from=recap`)

  const copy = () => {
    Clipboard.setStringAsync(tr.recapText(label, notes.length, top.map((t) => tr.tagCount(t.tag, t.count))))
    toast(tr.recapCopied)
  }
  const copyBtn = <IconButton icon="copy" label={tr.copyRecap} onPress={copy} />

  const H = phone ? (short ? 84 : 100) : 168
  const bar = scope === "week" ? (phone ? 5 : 6) : phone ? 3 : 4
  const chart = (
    <View accessibilityLabel={tr.notesPerDay} style={{ flexDirection: "row", marginHorizontal: scope === "week" ? (phone ? -9 : -20) : 0 }}>
      {series.map((p, i) => {
        const d = new Date(p.day)
        const on = i === sel && p.count > 0
        const name = scope === "week" ? WD[d.getDay()] : i === sel || d.getDate() === 1 || (d.getDate() % 7 === 0 && Math.abs(i - sel) > 1) ? String(d.getDate()) : ""
        const h = p.count ? Math.max(bar, (p.count / max) * H) : 1
        return (
          <Pressable key={p.day} onPress={() => (pick === i && p.count ? read(p.day) : setPick(i))} accessibilityRole="button" accessibilityState={{ selected: i === sel }} accessibilityLabel={tr.readDay(dates.dayMonth(lang, p.day), p.count)}
            style={[{ flex: 1, height: H + 42, alignItems: "center", justifyContent: "flex-end" }, NO_RING]}>
            {on && <Text style={[inter(600, 12, { color: box.ink, lineHeight: 15, marginBottom: 7, width: 40, textAlign: "center" })]}>{p.count}</Text>}
            {on && !th.classic ? <LinearGradient colors={[ACCENT[2], ACCENT[1], ACCENT[0]]} style={{ width: bar, height: h, borderRadius: bar / 2 }} />
              : <View style={{ width: bar, height: h, borderRadius: bar / 2, backgroundColor: !p.count ? box.ring : th.classic && !on ? mix(box.ink, box.page, 0.5) : box.ink }} />}
            <View style={{ height: 24, width: 30, alignItems: "center", justifyContent: "flex-end" }}>
              <Text style={(lang === "zh" ? cjk : inter)(i === sel ? 500 : 400, 12, { color: i === sel ? box.ink : box.sub, lineHeight: 15 })}>{name}</Text>
            </View>
          </Pressable>
        )
      })}
    </View>
  )
  const dayLine = picked && (
    <Enter key={picked.day} duration={200} dy={4} layer={false}>
      <Pressable onPress={() => read(picked.day)} disabled={!picked.count} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", marginTop: 12, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Text style={cjk(500, 14, { color: box.ink })}>{dates.weekday(lang, picked.day)}</Text>
        <Text style={cjk(400, 14, { color: box.sub, marginLeft: 8, flex: 1 })}>{dates.dayMonth(lang, picked.day)} · {tr.nNotes(picked.count)}</Text>
        {picked.count > 0 && <Icon name="chev" size={15} color={box.sub} />}
      </Pressable>
    </Enter>
  )
  const tags = (
    <View>
      <Text style={[small(box.sub, { marginBottom: 10 }), lang === "zh" && cjk(400, 12)]}>{tr.topTags}</Text>
      {top.length === 0 && <Text style={cjk(400, 15.5, { color: box.sub })}>{tr.noTagsIn(scope)}</Text>}
      {top.map((t) => (
        <Pressable key={t.tag} onPress={() => openOver(`/review/${encodeURIComponent(t.tag)}`)} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: short ? 3 : 4.5, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text numberOfLines={1} style={cjk(400, 15.5, { color: tagTitle(colorOf(t.tag), box), lineHeight: 23, flexShrink: 1 })}>{t.tag}</Text>
          <Text style={inter(400, 15.5, { color: box.sub, lineHeight: 23 })}>{t.count}</Text>
        </Pressable>
      ))}
    </View>
  )
  // Classic: a glass pill per tag, the first one smoky
  const pills = th.classic && top.map((t, i) => {
    const on = i ? th.classic!.panel : th.classic!.smoke
    return (
      <Pressable key={t.tag} onPress={() => openOver(`/review/${encodeURIComponent(t.tag)}`)} accessibilityRole="button" style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 }, NO_RING]}>
        <Panel smoke={!i} radius={22} style={{ height: phone ? 50 : 54, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Text numberOfLines={1} style={cjk(500, 15, { color: tagTitle(colorOf(t.tag), on), flexShrink: 1 })}>{t.tag}</Text>
          <Text style={inter(200, 26, { color: on.ink })}>{t.count}</Text>
        </Panel>
      </Pressable>
    )
  })
  const tagBox = pills && pills.length > 0 ? <View style={{ gap: phone ? 8 : 10, marginHorizontal: phone ? -12 : -6 }}>{pills}</View> : <Surface>{tags}</Surface>
  const scopes = <Tabs value={scope} underline={false} gap={22} onChange={(k) => { setScope(k); setPick(null); if (Platform.OS === "web") router.setParams({ scope: k === "month" ? k : undefined }) }} items={[{ key: "week", label: tr.scopes.week }, { key: "month", label: tr.scopes.month }]} />
  const unit = notes.length === 1 && lang === "en" ? "thought" : tr.thoughtsUnit

  if (phone) return (
    <Screen balls="recap" still={!!side}>
      <Bar label={tr.menuItems.recap} right={copyBtn} />
      {glide(<ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: 16 }}>
        <Hero title={title} sub={label} number={String(notes.length)} unit={unit} h={0} />
        <Surface style={{ marginTop: short ? 4 : 12 }}>{chart}{dayLine}</Surface>
        <View style={{ marginTop: short ? 18 : 26 }}>{tagBox}</View>
      </ScrollView>)}
      <View style={{ paddingHorizontal: EDGE, paddingTop: 12, paddingBottom: bottom + (short ? 12 : 24) }}>{scopes}</View>
    </Screen>
  )
  const colW = Math.min(w, COLUMN_MAX) - 2 * EDGE
  return (
    <Screen balls="recap" still={!!side}>
      <PageRow page="recap" big={title} small={label} right={copyBtn} />
      {glide(<ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: 40, flexGrow: 1 }}>
        <View style={{ flexGrow: 1, maxHeight: aside && th.element ? 620 : 440, minHeight: aside && th.element ? 520 : 420 }}>
          {aside && <View style={{ position: "absolute", left: -EDGE, right: -EDGE, top: 0, height: 400 }}><Backdrop place="aside" /></View>}
          <Text style={inter(th.classic ? 200 : 600, 84, { color: th.ink, letterSpacing: -3.8, lineHeight: 88, marginTop: 26 })}>{notes.length}</Text>
          <Text style={font(400, 14, { color: th.sub, marginTop: 5 })}>{unit}</Text>
          <View style={{ flex: 1, minHeight: 40 }} />
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 48 }}>
            <View style={{ flex: 1, maxWidth: colW - 300 }}>
              <Surface>{chart}<View style={{ minHeight: 34 }}>{dayLine}</View></Surface>
              <View style={{ marginTop: 16 }}>{scopes}</View>
            </View>
            <View style={{ width: 240, marginBottom: 74 }}>{tagBox}</View>
          </View>
        </View>
      </ScrollView>)}
    </Screen>
  )
}
