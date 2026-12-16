/** Appearance: the themes (an element each), the page behind them (the theme's, a colour, or on the web a photo) and
 *  whether the element shows. Saved on this device only. */
import { LinearGradient } from "expo-linear-gradient"
import { router } from "expo-router"
import { createElement, useState } from "react"
import { Platform, Pressable, ScrollView, Text, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { PHOTO_OK, removePhoto, savePhoto } from "../lib/photo"
import { CHEMISTRY, ELEMENTS, PRESETS, SPACE, TILE, type BgMode, type ThemeId } from "../lib/themes"
import { Backdrop } from "../ui/Backdrop"
import { ASIDE, useDims } from "../ui/compact"
import { ElementPicture, warmElement } from "../ui/Element"
import { Enter } from "../ui/Enter"
import { Bar, Hero, IconButton, Tabs, TitleButton, TopRow } from "../ui/Header"
import { COLUMN_MAX, Screen } from "../ui/Screen"
import { Divider } from "../ui/Sheet"
import { CustomColour } from "../ui/TagColorPicker"
import { useLook } from "../ui/ThemeProvider"
import { useToast } from "../ui/Toast"
import { cjk, EDGE, NO_RING, small } from "../ui/theme"

const back = () => (router.canGoBack() ? router.back() : router.replace("/"))

function Tile({ id, w, on, onPress }: { id: ThemeId; w: number; on: boolean; onPress: () => void }) {
  const { t, font } = useT()
  const { theme: th } = useLook()
  const { hero: [s0], box: [x0, y0, x1, y1] } = ELEMENTS[id]
  const s = id === "glass" ? 46 : s0 * 0.47
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.themes[id]} style={({ pressed }) => [{ width: w, opacity: pressed ? 0.7 : 1 }, NO_RING]}>
      <View style={{ height: 88, borderRadius: 20, boxShadow: on ? `0px 0px 0px 2px ${th.page}, 0px 0px 0px 3.5px ${th.ink}` : th.dark ? `0px 0px 0px 1px ${th.hair}` : undefined }}>
        <View style={{ flex: 1, borderRadius: 20, overflow: "hidden", backgroundColor: TILE[id] }}>
          {id === "glass" && <LinearGradient colors={["#DFE3E9", "#B9C0CA"]} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />}
          <View pointerEvents="none" style={{ position: "absolute", left: w / 2 - ((x0 + x1) / 2) * s, top: 44 - ((y0 + y1) / 2) * s }}><ElementPicture id={id} size={s} thumb /></View>
        </View>
      </View>
      <Text numberOfLines={1} style={font(on ? 600 : 400, 12.5, { color: on ? th.ink : th.sub, textAlign: "center", marginTop: 9 })}>{t.themes[id]}</Text>
    </Pressable>
  )
}

function Switch({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  const { theme: th } = useLook()
  const p = useDerivedValue(() => withTiming(on ? 1 : 0, { duration: 180, easing: Easing.out(Easing.quad) }), [on])
  const st = useAnimatedStyle(() => ({ transform: [{ translateX: p.value * 18 }] }))
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label} hitSlop={10}
      style={[{ width: 44, height: 26, borderRadius: 13, padding: 3, backgroundColor: on ? th.ink : th.ring }, NO_RING]}>
      <Animated.View style={[{ width: 20, height: 20, borderRadius: 10, backgroundColor: on ? th.inverse.ink : th.page }, st]} />
    </Pressable>
  )
}

/** a thin range slider (the photo is web only, so the browser's own input does) */
function Slider({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const { theme: th } = useLook()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16, height: 34 }}>
      <Text style={cjk(400, 14, { color: th.sub, width: 44 })}>{label}</Text>
      {createElement("input", { type: "range", min: 0, max, step: max / 60, value, "aria-label": label, onChange: (e: any) => onChange(Number(e.target.value)), style: { flex: 1, minWidth: 0, height: 22, margin: 0, accentColor: th.ink, cursor: "pointer" } })}
    </View>
  )
}

export default function Appearance() {
  const { t, font, lang } = useT()
  const { theme: th, look, setLook, reloadPhoto, photoUrl } = useLook()
  const toast = useToast()
  const { w, phone, short, aside } = useDims()
  const bottom = useSafeAreaInsets().bottom
  const [tab, setTab] = useState<BgMode>(look.bg)
  const width = phone ? w - 2 * EDGE : aside ? Math.min(w, COLUMN_MAX) - 2 * EDGE - ASIDE : Math.min(w - 2 * EDGE, 560)
  const cols = phone ? 3 : 5, gap = 14
  const tile = Math.floor((width - gap * (cols - 1)) / cols)
  const choose = async (id: ThemeId) => {
    if (id === look.theme && look.bg === "theme") return
    await warmElement(id)
    // a new theme comes with its own page colour; a photo stays
    if (look.bg === "colour") setTab("theme")
    setLook({ theme: id, ...(look.bg === "colour" ? { bg: "theme" as const } : {}) }, true)
  }
  const pickTab = (k: BgMode) => {
    setTab(k)
    if (k === "photo" && !look.photo) return // nothing to show until a photo is chosen
    if (k !== look.bg) setLook({ bg: k }, true)
  }
  const pickPhoto = () => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = "image/*"
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      try {
        const { avg } = await savePhoto(f)
        await reloadPhoto()
        setLook({ bg: "photo", photo: { avg, blur: look.photo?.blur ?? 0, dim: look.photo?.dim ?? 0.45 } }, true)
      } catch { toast(t.photoFailed) }
    }
    input.click()
  }
  const dropPhoto = async () => { setTab("theme"); setLook({ bg: "theme", photo: null }, true); await removePhoto(); await reloadPhoto() }

  const label = (x: string) => <Text style={[small(th.sub, { marginBottom: 12 }), lang === "zh" && cjk(400, 12)]}>{x}</Text>
  const grid = (ids: readonly ThemeId[]) => (
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", columnGap: gap, rowGap: 18 }}>
      {ids.map((id) => <Tile key={id} id={id} w={tile} on={look.theme === id} onPress={() => choose(id)} />)}
    </View>
  )
  const link = (x: string, f: () => void, strong = true) => (
    <Pressable onPress={f} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}><Text style={font(strong ? 500 : 400, 15, { color: strong ? th.ink : th.sub })}>{x}</Text></Pressable>
  )
  const modes = (["theme", "colour", ...(PHOTO_OK ? ["photo"] : [])] as BgMode[]).map((k) => ({ key: k, label: t.bgModes[k] }))

  return (
    <Screen>
      {phone ? <Bar back={back} /> : <TopRow left={<View style={{ flexDirection: "row", alignItems: "center", marginLeft: -9, gap: 4 }}><IconButton icon="back" label={t.back} onPress={back} /><TitleButton big={t.appearance} /></View>} />}
      <View style={{ flex: 1 }}>
        {aside && <Backdrop place="aside" />}
        <ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: bottom + 36 }}>
          {phone && <Hero title={t.appearance} element={false} h={short ? 74 : 98} />}
          <View style={{ width, paddingTop: phone ? 0 : 14 }}>
            {label(t.space)}
            {grid(SPACE)}
            <View style={{ height: 26 }} />
            {label(t.chemistry)}
            {grid(CHEMISTRY)}
            <View style={{ height: 26 }} />
            {label(t.classic)}
            {grid(["glass"])}
            <Divider gap={22} />
            {label(t.background)}
            <Tabs items={modes} value={tab} onChange={pickTab} />
            {tab === "colour" && (
              <Enter duration={220} dy={-4} layer={false} style={{ marginTop: 18 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  {PRESETS.map((c) => {
                    const on = look.colour.toUpperCase() === c
                    return <Pressable key={c} onPress={() => setLook({ bg: "colour", colour: c }, true)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.pageColour(c)}
                      style={[{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, boxShadow: on ? `0px 0px 0px 2px ${th.page}, 0px 0px 0px 3.5px ${th.ink}` : `0px 0px 0px 1px ${th.ring}` }, NO_RING]} />
                  })}
                </View>
                <CustomColour key={PRESETS.includes(look.colour) ? look.colour : "custom"} initial={look.colour} strip={[42, 93]} steps={[[50, 97], [45, 93], [38, 86], [30, 60], [30, 20], [24, 11]]} onLive={(c) => setLook({ bg: "colour", colour: c })} />
              </Enter>
            )}
            {tab === "photo" && Platform.OS === "web" && (
              <Enter duration={220} dy={-4} layer={false} style={{ marginTop: 18 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 22 }}>
                  {look.photo && photoUrl && createElement("img", { src: photoUrl, alt: "", style: { width: 44, height: 44, borderRadius: 12, objectFit: "cover" } })}
                  {link(look.photo ? t.changePhoto : t.choosePhoto, pickPhoto)}
                  {look.photo && link(t.removePhoto, dropPhoto, false)}
                </View>
                {look.photo && (
                  <View style={{ marginTop: 14 }}>
                    <Slider label={t.blur} value={look.photo.blur} max={30} onChange={(blur) => setLook({ photo: { ...look.photo!, blur } })} />
                    <Slider label={t.dim} value={look.photo.dim} max={0.9} onChange={(dim) => setLook({ photo: { ...look.photo!, dim } })} />
                  </View>
                )}
                <Text style={font(400, 12.5, { color: th.sub, marginTop: 10 })}>{t.photoNote}</Text>
              </Enter>
            )}
            <Divider gap={20} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 34 }}>
              <Text style={cjk(400, 15.5, { color: th.ink })}>{t.showElement}</Text>
              <Switch on={look.element} label={t.showElement} onPress={() => setLook({ element: !look.element })} />
            </View>
          </View>
        </ScrollView>
      </View>
    </Screen>
  )
}
