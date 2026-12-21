/** Phones, the Timeline: the side menu behind ☰. It slides in from the left over a shade: Orbit and how you are signed in,
 *  the spans (Day · Week · Month · All · Files; under Day its layouts), the saved views with their counts and "New view",
 *  then Board, Recap and Settings (the settings part of the old menu). It closes on a tap on the shade, a swipe to the
 *  left, Esc / Android's back, or a pick. Classic: in the colour of its boxes. */
import { router } from "expo-router"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { SPANS, type Span } from "../lib/calendar"
import { DAY_VIEWS, type DayView } from "../lib/dayView"
import { useT } from "../lib/lang"
import { live } from "../lib/notes"
import { useStore } from "../lib/store"
import { alpha, sheetTone } from "../lib/themes"
import { useViews } from "../lib/viewState"
import { IMPORTANT, matches, NO_FILTER } from "../lib/views"
import { Icon, type IconName } from "./Icon"
import { Orb } from "./Orb"
import { OnTone, useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"

const SPAN_ICON: Record<Span, IconName> = { day: "spanDay", week: "spanWeek", month: "spanMonth", all: "spanAll", files: "image" }
const web = Platform.OS === "web"
/** a sheet opened from the menu: on the apps the menu's own modal must be gone first */
const after = (f: () => void) => (web ? setTimeout(f, 0) : setTimeout(f, 300))

export function Drawer({ open, onClose, scope, onSpan, view, onView, onSettings }: {
  open: boolean; onClose: () => void; scope: Span; onSpan: (s: Span) => void; view: DayView; onView: (v: DayView) => void
  /** Settings: the settings part of the menu, as a sheet */ onSettings: () => void
}) {
  const winW = useWindowDimensions().width
  const W = Math.min(300, Math.round(winW * 0.82))
  const page = useTheme()
  const tone = sheetTone(page)
  const x = useSharedValue(-W)
  const [shown, setShown] = useState(open)
  useEffect(() => {
    if (open) {
      setShown(true)
      x.value = withTiming(0, { duration: 250, easing: Easing.out(Easing.cubic) })
    } else x.value = withTiming(-W, { duration: 190, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(setShown)(false) })
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  // web: Esc closes it
  useEffect(() => {
    if (!web || !open) return
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) onClose() }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [open, onClose])
  // a swipe to the left takes it away with the finger; far or fast enough, it closes
  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-16, 16])
    .onUpdate((e) => { x.value = Math.min(0, e.translationX) })
    .onEnd((e) => {
      if (e.translationX < -W / 3 || e.velocityX < -600) runOnJS(onClose)()
      else x.value = withTiming(0, { duration: 160 })
    })
  const panel = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-W, 0], [0, 1]) }))
  const { t } = useT()
  const classic = !!page.classic
  if (!shown && !open) return null
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: classic ? "rgba(20,22,26,0.22)" : page.dim }, shade]}>
        <Pressable style={[{ flex: 1 }, NO_RING]} onPress={onClose} accessibilityLabel={t.side.close} {...({ dataSet: { shade: "1" } } as object)} />
      </Animated.View>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View {...({ dataSet: { drawer: "1" } } as object)} accessibilityViewIsModal aria-modal
          style={[{ position: "absolute", left: 0, top: 0, bottom: 0, width: W, backgroundColor: tone.bg, borderTopRightRadius: 22, borderBottomRightRadius: 22, overflow: "hidden",
            boxShadow: tone.dark ? "0px 0px 0px 1px rgba(255,255,255,0.07), 8px 0px 40px rgba(0,0,0,0.45)" : "8px 0px 40px rgba(16,17,20,0.12)" }, panel]}>
          <OnTone tone={tone}>
            <Body onClose={onClose} scope={scope} onSpan={onSpan} view={view} onView={onView} onSettings={onSettings} />
          </OnTone>
        </Animated.View>
      </GestureDetector>
    </Modal>
  )
}

function Body({ onClose, scope, onSpan, view, onView, onSettings }: { onClose: () => void; scope: Span; onSpan: (s: Span) => void; view: DayView; onView: (v: DayView) => void; onSettings: () => void }) {
  const inset = useSafeAreaInsets()
  const th = useTheme() // the panel's colours (OnTone)
  const s = useStore()
  const vs = useViews()
  const { t, lang, font } = useT()
  const notes = useMemo(() => live(s.notes), [s.notes])
  const counts = useMemo(() => new Map(vs.views.map((v) => [v.id, notes.filter((n) => matches(n, v.filter)).length])), [vs.views, notes])
  const stars = useMemo(() => notes.filter((n) => n.star).length, [notes])
  const shadeOn = alpha(th.ink, th.dark ? 0.1 : 0.055)
  const sync = s.sync === "syncing" ? t.sync.syncing : s.sync === "offline" ? t.sync.offline : s.sync === "error" ? t.sync.error : t.sync.synced
  const how = s.mode === "account" ? t.side.account(sync) : s.mode === "demo" ? t.side.demo : t.side.local
  const head = (label: string) => <Text accessibilityRole="header" style={font(500, 11, { color: th.sub, letterSpacing: lang === "zh" ? 1 : 0.6, textTransform: "uppercase", paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4 })}>{label}</Text>
  const line = ({ key, icon, label, on, onPress, right, hook, left }: { key: string; icon?: IconName; label: string; on?: boolean; onPress: () => void; right?: string; hook: object; left?: ReactNode }) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} {...hook}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 14, borderRadius: 12, opacity: pressed ? 0.5 : 1 }, on && { backgroundColor: shadeOn }, NO_RING]}>
      <View style={{ width: 34 }}>{left ?? (icon && <Icon name={icon} size={19} sw={1.5} color={on ? th.ink : th.sub} />)}</View>
      <Text numberOfLines={1} style={font(on ? 600 : 400, 16, { color: th.ink, flexShrink: 1 })}>{label}</Text>
      <View style={{ flex: 1, minWidth: 10 }} />
      {right != null && <Text style={font(400, 13, { color: th.sub, fontVariant: ["tabular-nums"] })}>{right}</Text>}
    </Pressable>
  )
  const go = (f: () => void) => { onClose(); f() }
  const view_ = (id: string | null) => go(() => vs.pick(id))
  const dot = (on: boolean, star?: boolean) => star ? <Icon name={on ? "starOn" : "star"} size={14} sw={1.5} color={on ? th.ink : th.sub} />
    : <View style={{ width: 9, height: 9, marginLeft: 3, transform: [{ rotate: "45deg" }], borderWidth: 1.4, borderColor: on ? th.ink : th.sub, backgroundColor: on ? th.ink : "transparent" }} />
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: inset.top + 14, paddingBottom: inset.bottom + 14, paddingHorizontal: 8, flexGrow: 1 }} showsVerticalScrollIndicator={false}>
      {/* Orbit and the account */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingBottom: 12 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, boxShadow: `0px 0px 0px 1.5px ${alpha("#7B6CF6", 0.55)}` }}><Orb dark size={34} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={(lang === "zh" ? cjk : font)(600, 19, { color: th.ink, letterSpacing: -0.2 })}>{t.appName}</Text>
          <Text numberOfLines={1} {...({ dataSet: { drawaccount: s.mode } } as object)} style={font(400, 12.5, { color: s.mode === "account" && s.sync === "error" ? th.danger : th.sub, marginTop: 1 })}>{how}</Text>
        </View>
      </View>
      {/* the spans; under Day its layouts */}
      {SPANS.map((k) => (
        <View key={k}>
          {line({ key: k, icon: SPAN_ICON[k], label: t.scopes[k], on: k === scope, onPress: () => go(() => onSpan(k)), hook: { dataSet: { span: k }, "aria-selected": k === scope } })}
          {k === "day" && scope === "day" && <Layouts view={view} onView={(v) => go(() => onView(v))} />}
        </View>
      ))}
      {/* the views */}
      {head(t.saved.views)}
      {line({ key: "all", label: t.saved.allNotes, on: vs.active == null, onPress: () => view_(null), right: String(notes.length), left: <View style={{ marginLeft: 2, width: 11, height: 11, borderRadius: 6, borderWidth: 1.4, borderColor: vs.active == null ? th.ink : th.sub }} />, hook: { dataSet: { viewrow: t.saved.allNotes, on: vs.active == null ? "1" : "0" } } })}
      {vs.views.map((v) => line({ key: v.id, label: v.name, on: vs.active === v.id, onPress: () => view_(v.id), right: String(counts.get(v.id) ?? 0), left: dot(vs.active === v.id), hook: { dataSet: { viewrow: v.name, on: vs.active === v.id ? "1" : "0" } } }))}
      {line({ key: IMPORTANT, label: t.important, on: vs.active === IMPORTANT, onPress: () => view_(IMPORTANT), right: String(stars), left: dot(vs.active === IMPORTANT, true), hook: { dataSet: { viewrow: t.important, on: vs.active === IMPORTANT ? "1" : "0" } } })}
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          {line({ key: "new", label: t.saved.newView, onPress: () => go(() => after(() => vs.open({ k: "edit", id: null, filter: vs.active ? NO_FILTER : vs.filter }))), left: <Icon name="plus" size={16} sw={1.6} color={th.sub} />, hook: { dataSet: { btn: "newview" } } })}
        </View>
        {vs.views.length > 0 && (
          <Pressable onPress={() => go(() => after(() => vs.open({ k: "list" })))} accessibilityRole="button" hitSlop={8} {...({ dataSet: { btn: "editviews" } } as object)}
            style={({ pressed }) => [{ paddingHorizontal: 14, height: 44, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={font(400, 13.5, { color: th.sub })}>{t.saved.edit}</Text>
          </Pressable>
        )}
      </View>
      <View style={{ flex: 1, minHeight: 12 }} />
      <View style={{ height: 1, backgroundColor: th.hair, marginHorizontal: 12, marginBottom: 6 }} />
      {line({ key: "board", icon: "board", label: t.menuItems.board, onPress: () => go(() => router.replace("/board")), hook: { dataSet: { menurow: "board" } } })}
      {line({ key: "recap", icon: "recap", label: t.menuItems.recap, onPress: () => go(() => router.replace("/recap")), hook: { dataSet: { menurow: "recap" } } })}
      {line({ key: "settings", icon: "settings", label: t.settings, onPress: () => go(() => after(onSettings)), hook: { dataSet: { menurow: "settings" } } })}
    </ScrollView>
  )
}

/** under Day: its layouts (List · Sessions · Tags · Chat) as a small segmented switch */
function Layouts({ view, onView }: { view: DayView; onView: (v: DayView) => void }) {
  const th = useTheme()
  const { t, font } = useT()
  const narrow = useWindowDimensions().width < 350
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t.side.layout} style={{ flexDirection: "row", marginLeft: narrow ? 40 : 48, marginRight: narrow ? 6 : 10, marginTop: 2, marginBottom: 6, padding: 2, borderRadius: 10, backgroundColor: alpha(th.ink, th.dark ? 0.1 : 0.06) }}>
      {DAY_VIEWS.map((k) => {
        const on = k === view
        return (
          <Pressable key={k} onPress={() => onView(k)} accessibilityRole="radio" aria-checked={on} {...({ dataSet: { layout: k, on: on ? "1" : "0" } } as object)}
            style={({ pressed }) => [{ flex: 1, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 },
              on && { backgroundColor: th.dark ? alpha(th.ink, 0.18) : th.bg, boxShadow: th.dark ? undefined : "0px 1px 2px rgba(0,0,0,0.12)" }, NO_RING]}>
            <Text numberOfLines={1} style={font(on ? 600 : 400, narrow ? 11 : 12, { color: on ? th.ink : th.sub })}>{t.views[k]}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
