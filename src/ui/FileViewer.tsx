/** A note's pictures, full screen: a dark page, the picture fitted, its name and "2 of 5", close and download, and a
 *  strip of the note's pictures to tap. A swipe, the arrow keys or the arrows at the sides go to the next one; Esc, the
 *  x, the system's back or a pull down close it. One for the whole app (lib/viewing.ts says what it shows). */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Linking, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { link, useFileLink } from "../lib/fileLinks"
import { useT } from "../lib/lang"
import { closeViewer, showInViewer, squareInStage, stepViewer, swipeTo, useViewing } from "../lib/viewing"
import { isPhone } from "./compact"
import { Picture } from "./Files"
import { Icon, type IconName } from "./Icon"
import { cjk, inter, NO_RING } from "./theme"
import { useToast } from "./Toast"

const web = Platform.OS === "web"
const PAGE = "#0E1013", QUIET = "rgba(255,255,255,0.6)"
const STRIP = 46

export function FileViewer() {
  const v = useViewing()
  const { t } = useT()
  const toast = useToast()
  const { top, bottom } = useSafeAreaInsets()
  const { width: W } = useWindowDimensions()
  const from = useRef<{ x: number; y: number } | null>(null)
  const strip = useRef<ScrollViewInstance>(null)
  const open = !!v, index = v?.index ?? 0, n = v?.files.length ?? 0
  const cur = v?.files[index]
  const dl = useFileLink(cur, "download", { fresh: true, off: !open || !web })
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const [whole, setWhole] = useState<string | null>(null) // the picture whose whole self has arrived
  // web: the arrow keys (Esc is the Modal's own)
  useEffect(() => {
    if (!web || !open) return
    const key = (e: KeyboardEvent) => {
      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
      if (!by || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      e.stopPropagation()
      stepViewer(by)
    }
    window.addEventListener("keydown", key, true)
    return () => window.removeEventListener("keydown", key, true)
  }, [open])
  // the one shown stays in sight in the strip
  useEffect(() => { if (open) strip.current?.scrollTo({ x: Math.max(0, index * (STRIP + 8) - W / 2 + STRIP), animated: true }) }, [open, index, W])
  if (!v || !cur) return null
  const phone = isPhone(W)
  const sq = squareInStage(room.w, room.h, cur.w, cur.h)
  const save = async () => {
    const url = await link(cur, "download")
    if (!url) return toast(t.files.unavailable)
    Linking.openURL(url).catch(() => toast(t.files.unavailable))
  }
  const round = (icon: IconName, label: string, onPress: () => void, extra?: object) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} {...extra}
      style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Icon name={icon} size={20} sw={1.8} color="#FFFFFF" />
    </Pressable>
  )
  const side = (by: 1 | -1, label: string): ReactNode => {
    const off = by < 0 ? index === 0 : index === n - 1
    return (
      <Pressable onPress={() => stepViewer(by)} disabled={off} accessibilityRole="button" accessibilityLabel={label} aria-disabled={off} {...({ dataSet: { viewerStep: by > 0 ? "next" : "previous" } } as object)}
        style={({ pressed }) => [{ position: "absolute", top: "50%", marginTop: -22, [by < 0 ? "left" : "right"]: 12, width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.10)", alignItems: "center", justifyContent: "center", opacity: off ? 0 : pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name={by < 0 ? "left" : "chev"} size={20} sw={1.8} color="#FFFFFF" />
      </Pressable>
    )
  }
  return (
    <Modal visible animationType="fade" onRequestClose={closeViewer} statusBarTranslucent>
      <View {...({ dataSet: { viewer: String(index + 1) } } as object)} accessibilityLabel={t.files.viewer} style={{ flex: 1, backgroundColor: PAGE, paddingTop: top, paddingBottom: bottom }}>
        <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 6, gap: 4 }}>
          {round("close", t.close, closeViewer, { dataSet: { viewerClose: "1" } })}
          <Text numberOfLines={1} style={[cjk(500, 14, { color: "#FFFFFF" }), { flex: 1 }]}>
            {cur.name}
            {n > 1 && <Text {...({ dataSet: { viewerCount: "1" } } as object)} style={inter(400, 14, { color: QUIET })}>{`  ·  ${t.files.nOfM(index + 1, n)}`}</Text>}
          </Text>
          {/* web: a real link, so the browser saves it under its own name; the apps hand the address to the system */}
          {web ? (
            <Pressable {...({ href: dl.url, hrefAttrs: { download: cur.name, target: "_blank", rel: "noopener noreferrer" }, dataSet: { viewerDownload: "1" } } as object)} disabled={!dl.url} accessibilityRole="link" accessibilityLabel={t.files.download}
              style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: !dl.url ? 0.35 : pressed ? 0.5 : 1 }, NO_RING]}>
              <Icon name="download" size={20} sw={1.7} color="#FFFFFF" />
            </Pressable>
          ) : round("download", t.files.download, save)}
        </View>
        {/* the picture: its small square at once, where its middle will be; the whole one over it when it has arrived. A finger swipes here */}
        <View style={{ flex: 1 }} {...({ dataSet: { viewerStage: cur.id } } as object)}
          onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
          onResponderGrant={(e) => { from.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } }}
          onResponderRelease={(e) => {
            const a = from.current
            from.current = null
            if (!a) return
            const to = swipeTo(e.nativeEvent.pageX - a.x, e.nativeEvent.pageY - a.y)
            if (to === "close") closeViewer()
            else if (to) stepViewer(to)
          }}>
          <View key={cur.id} pointerEvents="none" onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; setRoom((r) => (r.w === w && r.h === h ? r : { w, h })) }}
            style={{ flex: 1, marginHorizontal: phone ? 0 : 68, marginVertical: 8 }}>
            {cur.thumb && sq && whole !== cur.id && <View style={{ position: "absolute", left: sq.left, top: sq.top, width: sq.side, height: sq.side }}><Picture file={cur} variant="thumb" eager /></View>}
            <Picture file={cur} variant="full" fit="contain" eager onShown={() => setWhole(cur.id)} />
          </View>
          {!phone && n > 1 && side(-1, t.files.previous)}
          {!phone && n > 1 && side(1, t.files.next)}
        </View>
        {n > 1 && (
          <View style={{ height: STRIP + 12 }}>
            <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 8, paddingHorizontal: 16, height: STRIP + 12 }}>
              {v.files.map((f, i) => {
                const on = i === index
                return (
                  <Pressable key={f.id} onPress={() => showInViewer(i)} accessibilityRole="button" accessibilityLabel={t.files.picture(f.name, i + 1, n)} aria-current={on} {...({ dataSet: { viewerThumb: String(i + 1) } } as object)}
                    style={[{ width: STRIP, height: STRIP, borderRadius: 10, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)", opacity: on ? 1 : 0.55 }, on && { boxShadow: "0px 0px 0px 2px #FFFFFF" }, NO_RING]}>
                    <Picture file={f} variant={f.thumb ? "thumb" : "full"} eager />
                  </Pressable>
                )
              })}
            </ScrollView>
          </View>
        )}
        <Text numberOfLines={1} style={cjk(400, 12, { color: QUIET, textAlign: "center", paddingHorizontal: 24, marginTop: n > 1 ? 8 : 0, marginBottom: 14, minHeight: 16 })}>{v.caption}</Text>
      </View>
    </Modal>
  )
}
