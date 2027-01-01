/** Appearance: the themes (an element each), the page behind them (the theme's, a colour, or on the web a photo) and
 *  whether the element shows; then how the app behaves here: the rich writing box (web) and how a note's options open
 *  (a swipe left or a long press). Saved on this device only. */
import { LinearGradient } from "expo-linear-gradient"
import { router } from "expo-router"
import { createElement, useState } from "react"
import { Platform, Pressable, ScrollView, Text, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { PHOTO_OK, removePhoto, savePhoto } from "../lib/photo"
import { setChats, useChatsLook } from "../lib/chatsPref"
import { RICH_OK, setRichEditor, useRichEditor } from "../lib/richPref"
import { setTrayOpen, TRAY_OPENS, useTrayOpen } from "../lib/trayPref"
import { BOX_PRESETS, BUBBLE_PRESETS, BUBBLE_STYLES, CHEMISTRY, ELEMENTS, PRESETS, SPACE, TILE, type BgMode, type ThemeId } from "../lib/themes"
import { Backdrop } from "../ui/Backdrop"
import { ASIDE, useDims } from "../ui/compact"
import { ElementPicture, warmElement } from "../ui/Element"
import { Enter, pageFrom } from "../ui/Enter"
import { Surface } from "../ui/Glass"
import { stay } from "../lib/webHistory"
import { Bar, Hero, IconButton, Tabs, TitleButton, TopRow } from "../ui/Header"
import { Orb } from "../ui/Orb"
import { COLUMN_MAX, Screen } from "../ui/Screen"
import { Divider } from "../ui/Sheet"
import { CustomColour } from "../ui/TagColorPicker"
import { useLook, useOnBox } from "../ui/ThemeProvider"
import { useToast } from "../ui/Toast"
import { cjk, EDGE, NO_RING, small } from "../ui/theme"

const back = () => (router.canGoBack() ? router.back() : router.replace(stay("/") as never))

/** Classic in small: the two balls (not on Classic Grey) and a white panel with its line of dots */
function ClassicThumb({ w, grey }: { w: number; grey: boolean }) {
  const pw = Math.min(84, w * 0.62)
  return (
    <View pointerEvents="none" style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      {!grey && <View style={{ position: "absolute", left: -14, top: 8 }}><Orb size={48} opacity={0.9} /></View>}
      {!grey && <View style={{ position: "absolute", right: -12, bottom: -8 }}><Orb dark size={52} /></View>}
      <View style={{ width: pw, padding: 10, gap: 7, borderRadius: 11, backgroundColor: grey ? "#FFFFFF" : "#F5F7F9", boxShadow: grey ? "0px 2px 8px rgba(28,31,36,0.07)" : "0px 6px 16px rgba(50,60,80,0.14)" }}>
        {[0.78, 0.5, 0.64].map((k, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: i === 2 ? "#1C1F24" : "#A9AFB9" }} />
            <View style={{ width: (pw - 30) * k, height: 3, borderRadius: 1.5, backgroundColor: i === 2 ? "#4A5160" : "#C3C8D0" }} />
          </View>
        ))}
      </View>
    </View>
  )
}

function Tile({ id, w, on, onPress }: { id: ThemeId; w: number; on: boolean; onPress: () => void }) {
  const { t, font } = useT()
  const { theme: th } = useLook()
  const { hero: [s0], box: [x0, y0, x1, y1] } = ELEMENTS[id]
  const s = id === "glass" ? 46 : s0 * 0.47
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t.themes[id]} style={({ pressed }) => [{ width: w, opacity: pressed ? 0.7 : 1 }, NO_RING]}>
      <View style={{ height: 88, borderRadius: 20, boxShadow: on ? `0px 0px 0px 2px ${th.page}, 0px 0px 0px 3.5px ${th.ink}` : th.dark ? `0px 0px 0px 1px ${th.hair}` : undefined }}>
        <View style={{ flex: 1, borderRadius: 20, overflow: "hidden", backgroundColor: TILE[id] }}>
          {(id === "glass" || id === "classic") && <LinearGradient colors={["#DFE3E9", "#B9C0CA"]} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />}
          {id === "classic" || id === "classic-grey" ? <ClassicThumb w={w} grey={id !== "classic"} />
            : <View pointerEvents="none" style={{ position: "absolute", left: w / 2 - ((x0 + x1) / 2) * s, top: 44 - ((y0 + y1) / 2) * s }}><ElementPicture id={id} size={s} thumb /></View>}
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

/** a small chat in the bubbles' colour, right under their swatches: what a pick looks like at once */
function BubbleSample() {
  const { t } = useT()
  const { theme } = useLook(), b = theme.bubble, f = theme.bubbleFace
  const words = t.bubbles.sample
  return (
    <View {...({ dataSet: { bubblesample: "1" } } as object)} style={{ marginTop: 16, alignItems: "flex-end", gap: 6 }}>
      {words.map((w, i) => (
        <View key={i} style={{ maxWidth: "80%", paddingVertical: 8, paddingHorizontal: 14, borderRadius: 17, zIndex: 0, backgroundColor: f.glass ? undefined : b.bg, boxShadow: f.glow ?? (theme.classic && !f.glass ? "0px 3px 10px rgba(28,31,36,0.10)" : undefined) }}>
          {f.glass && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderRadius: 17, overflow: "hidden", zIndex: -1 }}>
            <LinearGradient colors={f.glass} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
            <View style={{ position: "absolute", top: 0, left: 10, right: 10, height: 1, backgroundColor: f.hi! }} />
          </View>}
          <Text style={cjk(400, 14.5, { color: b.ink })}>{w}{i === words.length - 1 && <Text style={{ color: b.sub }}>{"  09:41"}</Text>}</Text>
        </View>
      ))}
    </View>
  )
}

export default function Appearance() {
  const { t, font, lang } = useT()
  const { look, setLook, reloadPhoto, photoUrl } = useLook(), th = useOnBox() // Classic: the settings stand on a box
  const toast = useToast()
  const { w, phone, short, aside } = useDims()
  const bottom = useSafeAreaInsets().bottom
  const [tab, setTab] = useState<BgMode>(look.bg)
  const ownBubble = look.bubble !== "auto" && !BUBBLE_PRESETS.includes(look.bubble)
  const [mixing, setMixing] = useState(ownBubble) // the bubbles' own colour picker is open
  useState(() => pageFrom("appearance")) // not in the title row: the page opened after it fades in where it stands
  const rich = useRichEditor()
  const chats = useChatsLook() === true
  const trayOpen = useTrayOpen()
  const width = phone ? w - 2 * EDGE : aside ? Math.min(w, COLUMN_MAX) - 2 * EDGE - ASIDE : Math.min(w - 2 * EDGE, 560)
  const cols = phone ? 3 : 5, gap = 14, inset = th.classic ? (phone ? 8 : 28) : 0 // the panel around it all
  const tile = Math.floor((width - inset - gap * (cols - 1)) / cols)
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

  const settings = (
    <>
      {label(t.space)}
      {grid(SPACE)}
      <View style={{ height: 26 }} />
      {label(t.chemistry)}
      {grid(CHEMISTRY)}
      <View style={{ height: 26 }} />
      {label(t.glass)}
      {grid(["glass", "classic", "classic-grey"])}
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
          <CustomColour initial={look.colour} onLive={(c) => setLook({ bg: "colour", colour: c })} />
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
      {/* Classic: the boxes follow the page (white, smoky on a dark one), or take a colour: light boxes over a dark photo */}
      {th.classic && <>
        <View style={{ height: 24 }} />
        {label(t.boxes.title)}
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          {["auto", ...BOX_PRESETS].map((c) => {
            const on = look.box === c, auto = c === "auto"
            return <Pressable key={c} onPress={() => setLook({ box: c }, true)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={auto ? t.boxes.autoLabel : t.boxes.colour(c)}
              style={[{ minWidth: 30, height: 30, borderRadius: 15, justifyContent: "center", paddingHorizontal: auto ? 13 : 0, backgroundColor: auto ? undefined : c, boxShadow: on ? `0px 0px 0px 2px ${th.page}, 0px 0px 0px 3.5px ${th.ink}` : `0px 0px 0px 1px ${th.ring}` }, NO_RING]}>
              {auto && <Text style={font(on ? 600 : 400, 13, { color: on ? th.ink : th.sub })}>{t.boxes.auto}</Text>}
            </Pressable>
          })}
        </View>
      </>}
      {/* every look: the chat bubbles' colour (all alike). Auto = soft grey on a dark page, dark on a light one */}
      <View style={{ height: 24 }} />
      {label(t.bubbles.title)}
      <View {...({ dataSet: { bubbles: "1" } } as object)} accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: phone ? 9 : 12 }}>
        {["auto", ...BUBBLE_PRESETS, "+"].map((c) => {
          const auto = c === "auto", more = c === "+", on = more ? mixing || ownBubble : look.bubble === c && !mixing
          const ring = on ? `0px 0px 0px 2px ${th.page}, 0px 0px 0px 3.5px ${th.ink}` : `0px 0px 0px 1px ${th.ring}`
          return <Pressable key={c} {...({ dataSet: { bubble: c } } as object)} onPress={() => { setMixing(more); if (!more) setLook({ bubble: c }) }} accessibilityRole="radio" accessibilityState={{ checked: on }}
            accessibilityLabel={auto ? t.bubbles.autoLabel : more ? t.colourMore : t.bubbles.colour(c)}
            style={[{ minWidth: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", paddingHorizontal: auto ? 13 : 0, backgroundColor: auto || more ? undefined : c, boxShadow: ring }, NO_RING]}>
            {auto && <Text style={font(on ? 600 : 400, 13, { color: on ? th.ink : th.sub })}>{t.boxes.auto}</Text>}
            {more && <Text style={font(400, 17, { color: on ? th.ink : th.sub, lineHeight: 20 })}>+</Text>}
          </Pressable>
        })}
      </View>
      {(mixing || ownBubble) && (
        <CustomColour initial={look.bubble === "auto" ? th.bubble.bg : look.bubble} onLive={(c) => setLook({ bubble: c })} />
      )}
      {/* how the bubbles stand out: nothing (their colour alone), a touch lighter, a faint glow or see-through glass */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 20, rowGap: 12, minHeight: 34, marginTop: 18 }}>
        <Text style={cjk(400, 15.5, { color: th.ink })}>{t.bubbleStyle.title}</Text>
        <Tabs items={BUBBLE_STYLES.map((k) => ({ key: k, label: t.bubbleStyle.styles[k] }))} value={look.bubbleStyle} onChange={(k) => setLook({ bubbleStyle: k })} hook="bubblestyle" label={t.bubbleStyle.title} gap={phone ? 20 : 26} />
      </View>
      <BubbleSample />
      {look.theme !== "classic-grey" && <>
        <Divider gap={20} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 34 }}>
          <Text style={cjk(400, 15.5, { color: th.ink })}>{t.showElement}</Text>
          <Switch on={look.element} label={t.showElement} onPress={() => setLook({ element: !look.element })} />
        </View>
      </>}
      {/* the Chats look (EV0-142): off until turned on */}
      <Divider gap={20} />
      <View {...({ dataSet: { chatslook: chats ? "on" : "off" } } as object)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 34, gap: 16 }}>
        <View style={{ flexShrink: 1 }}>
          <Text style={cjk(400, 15.5, { color: th.ink })}>{t.chats.title}</Text>
          <Text style={font(400, 12.5, { color: th.sub, marginTop: 3 })}>{t.chats.lookNote}</Text>
        </View>
        <Switch on={chats} label={t.chats.title} onPress={() => setChats(!chats)} />
      </View>
      {/* web only: the writing box shows Markdown as it is typed (ui/RichField); off until turned on */}
      {RICH_OK && <>
        <Divider gap={20} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 34, gap: 16 }}>
          <View style={{ flexShrink: 1 }}>
            <Text style={cjk(400, 15.5, { color: th.ink })}>{t.richEditor}</Text>
            <Text style={font(400, 12.5, { color: th.sub, marginTop: 3 })}>{t.richEditorNote}</Text>
          </View>
          <Switch on={rich} label={t.richEditor} onPress={() => setRichEditor(!rich)} />
        </View>
      </>}
      {/* how a note's options open: a long press on an empty part of it (the usual way) or a swipe to the left */}
      <Divider gap={20} />
      <View accessibilityLabel={t.trayOpen} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 20, rowGap: 12, minHeight: 34 }}>
        <Text style={cjk(400, 15.5, { color: th.ink })}>{t.trayOpen}</Text>
        <Tabs items={[...TRAY_OPENS].reverse().map((k) => ({ key: k, label: t.trayOpens[k] }))} value={trayOpen} onChange={setTrayOpen} />
      </View>
      <Text style={font(400, 12.5, { color: th.sub, marginTop: 8 })}>{t.trayOpenNote}</Text>
    </>
  )

  return (
    <Screen>
      {phone ? <Bar back={back} /> : <TopRow left={<View style={{ flexDirection: "row", alignItems: "center", marginLeft: th.classic ? 0 : -9, gap: th.classic ? 14 : 4 }}><IconButton icon="back" label={t.back} onPress={back} /><TitleButton big={t.appearance} /></View>} />}
      <View style={{ flex: 1 }}>
        {aside && <Backdrop place="aside" />}
        <ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: bottom + 36 }}>
          {phone && <Hero title={t.appearance} element={false} h={short ? 74 : 98} />}
          <View style={{ width, paddingTop: phone ? 0 : 14 }}>
            {th.classic ? <Surface pad={20}>{settings}</Surface> : settings}
          </View>
        </ScrollView>
      </View>
    </Screen>
  )
}
