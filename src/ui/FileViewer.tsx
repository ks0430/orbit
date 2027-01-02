/** A note's pictures, full screen: a dark page, the picture fitted, its name and "2 of 5", close and download, and a
 *  strip of the note's pictures to tap. A swipe, the arrow keys or the arrows at the sides go to the next one; Esc, the
 *  x, the system's back or a pull down close it. One for the whole app (lib/viewing.ts says what it shows).
 *  From the Files tab it goes through every picture on that page ("3 of 131"), and shows the picture's note with it: a
 *  white panel at the side on wide screens, a sheet under the picture on phones (a tap on it shows all its words), with
 *  "Open the note". The picture zooms (ui/Zoom): wheel, pinch, a click or a double tap, the − / + in the bar. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Linking, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View, type ScrollViewInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { link, useFileLink } from "../lib/fileLinks"
import { splitFiles } from "../lib/files"
import { noteWords } from "../lib/gallery"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { parseTags, shownAt, type Note } from "../lib/notes"
import type { Tone } from "../lib/themes"
import { closeViewer, showInViewer, squareInStage, stepViewer, stripWindow, swipeTo, useViewing, type Viewing } from "../lib/viewing"
import { useBackCloses } from "../lib/webHistory"
import { isPhone } from "./compact"
import { FIT } from "../lib/zoom"
import { FileLink, Picture } from "./Files"
import { Icon, type IconName } from "./Icon"
import { cjk, inter, NO_RING } from "./theme"
import { useToast } from "./Toast"
import { ZoomBar, ZoomStage, useZoomer } from "./Zoom"
import { useModalBar } from "./modalBar"

const web = Platform.OS === "web"
const PAGE = "#0E1013", QUIET = "rgba(255,255,255,0.6)"
const STRIP = 46
/** the note's panel beside the picture (wide screens), and its colours: white whatever the page's look */
const PANEL = 360
const PAPER: Tone = { ink: "#1C1F24", sub: "#6B7079", hair: "rgba(28,31,36,0.08)", bg: "#FFFFFF", code: "#F1F2F4", ring: "#C9CDD3", dark: false }

export function FileViewer() {
  const v = useViewing()
  const { t } = useT()
  const toast = useToast()
  const { top, bottom } = useSafeAreaInsets()
  const { width: W } = useWindowDimensions()
  const zm = useZoomer()
  const strip = useRef<ScrollViewInstance>(null)
  const open = !!v, index = v?.index ?? 0, n = v?.files.length ?? 0
  const cur = v?.files[index]
  const dl = useFileLink(cur, "download", { fresh: true, off: !open || !web })
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const [whole, setWhole] = useState<string | null>(null) // the picture whose whole self has arrived
  useBackCloses(open, closeViewer)
  // another picture, or closed: fitted again
  zm.pic = { w: cur?.w, h: cur?.h }
  useEffect(() => { zm.set(FIT) }, [open, cur?.id]) // eslint-disable-line react-hooks/exhaustive-deps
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
  const [first, last] = stripWindow(index, n)
  useEffect(() => { if (open) strip.current?.scrollTo({ x: Math.max(0, (index - first) * ((isPhone(W) ? 36 : STRIP) + 8) - (W - (v?.notes && !isPhone(W) ? PANEL : 0)) / 2 + (isPhone(W) ? 36 : STRIP)), animated: true }) }, [open, index, W, first]) // eslint-disable-line react-hooks/exhaustive-deps
  const bar = useModalBar(!!v && !!cur, true) // the viewer is black: light clock (iOS)
  if (!v || !cur) return null
  const phone = isPhone(W)
  const ts = phone ? 36 : STRIP // the strip of small pictures: smaller on phones, the picture keeps the room
  const note = v.notes?.[index]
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
    <Modal visible={!bar.held} onShow={bar.onShow} animationType="fade" onRequestClose={closeViewer} statusBarTranslucent>
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: PAGE }}>
      <View {...({ dataSet: { viewer: String(index + 1) } } as object)} accessibilityLabel={t.files.viewer} style={{ flex: 1, minWidth: 0, backgroundColor: PAGE, paddingTop: top, paddingBottom: note && phone ? 0 : bottom }}>
        <View style={{ height: phone ? 48 : 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 6, gap: 4 }}>
          {round("close", t.close, closeViewer, { dataSet: { viewerClose: "1" } })}
          <Text numberOfLines={1} style={[cjk(500, 14, { color: "#FFFFFF" }), { flex: 1 }]}>
            {cur.name}
            {n > 1 && <Text {...({ dataSet: { viewerCount: "1" } } as object)} style={inter(400, 14, { color: QUIET })}>{`  ·  ${t.files.nOfM(index + 1, n)}`}</Text>}
          </Text>
          <ZoomBar zm={zm} compact={phone} labels={t.files} />
          {/* web: a real link, so the browser saves it under its own name; the apps hand the address to the system */}
          {web ? (
            <Pressable {...({ href: dl.url, hrefAttrs: { download: cur.name, target: "_blank", rel: "noopener noreferrer" }, dataSet: { viewerDownload: "1" } } as object)} disabled={!dl.url} accessibilityRole="link" accessibilityLabel={t.files.download}
              style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: !dl.url ? 0.35 : pressed ? 0.5 : 1 }, NO_RING]}>
              <Icon name="download" size={20} sw={1.7} color="#FFFFFF" />
            </Pressable>
          ) : round("download", t.files.download, save)}
        </View>
        {/* the picture: its small square at once, where its middle will be; the whole one over it when it has arrived.
            It zooms (ui/Zoom); fitted, a finger swipes here */}
        <ZoomStage zm={zm} dataSet={{ viewerStage: cur.id }} roomStyle={{ marginHorizontal: phone ? 0 : 68, marginVertical: phone ? 4 : 8 }}
          onRoom={(w, h) => setRoom((r) => (r.w === w && r.h === h ? r : { w, h }))}
          onSwipe={(dx, dy) => {
            const to = swipeTo(dx, dy)
            if (to === "close") closeViewer()
            else if (to) stepViewer(to)
          }}
          over={<>{!phone && n > 1 && side(-1, t.files.previous)}{!phone && n > 1 && side(1, t.files.next)}</>}>
          <View key={cur.id} style={{ flex: 1 }}>
            {cur.thumb && sq && whole !== cur.id && <View style={{ position: "absolute", left: sq.left, top: sq.top, width: sq.side, height: sq.side }}><Picture file={cur} variant="thumb" eager /></View>}
            <Picture file={cur} variant="full" fit="contain" eager onShown={() => setWhole(cur.id)} />
          </View>
        </ZoomStage>
        {n > 1 && (
          <View style={{ height: ts + 12 }}>
            <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 8, paddingHorizontal: 16, height: ts + 12 }}>
              {v.files.slice(first, last).map((f, k) => {
                const i = first + k, on = i === index
                return (
                  <Pressable key={f.id} onPress={() => showInViewer(i)} accessibilityRole="button" accessibilityLabel={t.files.picture(f.name, i + 1, n)} aria-current={on} {...({ dataSet: { viewerThumb: String(i + 1) } } as object)}
                    style={[{ width: ts, height: ts, borderRadius: phone ? 8 : 10, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)", opacity: on ? 1 : 0.55 }, on && { boxShadow: "0px 0px 0px 2px #FFFFFF" }, NO_RING]}>
                    <Picture file={f} variant={f.thumb ? "thumb" : "full"} eager />
                  </Pressable>
                )
              })}
            </ScrollView>
          </View>
        )}
        {note ? phone && <NoteSheet v={v} note={note} bottom={bottom} />
          : <Text numberOfLines={1} style={cjk(400, 12, { color: QUIET, textAlign: "center", paddingHorizontal: 24, marginTop: n > 1 ? 8 : 0, marginBottom: 14, minHeight: 16 })}>{v.caption}</Text>}
      </View>
      {note && !phone && <NotePanel v={v} note={note} top={top} bottom={bottom} download={web ? dl.url : undefined} name={cur.name} onSave={save} />}
      </View>
    </Modal>
  )
}

/** what the panel and the sheet say about the note: its day and time, title, words, tags, its other pictures and files */
function useAbout(v: Viewing, note: Note) {
  const { lang } = useT()
  return useMemo(() => {
    const { pictures, others } = splitFiles(note.files)
    const w = noteWords(note)
    return { stamp: dates.stamp(lang, shownAt(note)), ...w, title: w.title || note.files?.[0]?.name || "", tags: parseTags(note.body), pictures, others }
  }, [note, lang, v.files]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** "Open the note": the viewer closes, the note's day opens with the note in sight */
function OpenNote({ v, note, flex, small }: { v: Viewing; note: Note; flex?: boolean; small?: boolean }) {
  const { t, font } = useT()
  const label = v.inChat ? t.chats.showInChat : t.gallery.openNote, icon = v.inChat ? "chat" : "notes"
  // phones: a small round button beside the note's words, so the picture keeps the room
  if (small) return (
    <Pressable onPress={() => { closeViewer(); v.onNote?.(note) }} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} {...({ dataSet: { viewerOpenNote: note.id } } as object)}
      style={({ pressed }) => [{ width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 }, NO_RING]}>
      <Icon name={icon} size={19} sw={1.6} color="#FFFFFF" />
    </Pressable>
  )
  return (
    <Pressable onPress={() => { closeViewer(); v.onNote?.(note) }} accessibilityRole="button" {...({ dataSet: { viewerOpenNote: note.id } } as object)}
      style={({ pressed }) => [{ height: 48, borderRadius: 24, backgroundColor: PAPER.ink, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, paddingHorizontal: 22, opacity: pressed ? 0.8 : 1 }, flex && { flex: 1 }, NO_RING]}>
      <Icon name={icon} size={18} sw={1.6} color="#FFFFFF" />
      <Text style={font(500, 15, { color: "#FFFFFF" })}>{label}</Text>
    </Pressable>
  )
}

/** wide screens: the note beside the picture */
function NotePanel({ v, note, top, bottom, download, name, onSave }: { v: Viewing; note: Note; top: number; bottom: number; download?: string; name: string; onSave: () => void }) {
  const { t, font } = useT()
  const a = useAbout(v, note)
  const cur = v.files[v.index]
  const jump = (id: string) => { const i = v.files.findIndex((f) => f.id === id); if (i >= 0) showInViewer(i) }
  return (
    <View {...({ dataSet: { viewerPanel: note.id } } as object)} style={{ width: PANEL, backgroundColor: PAPER.bg, paddingTop: top + 26, paddingBottom: bottom + 24, paddingHorizontal: 24 }}>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <Text style={inter(400, 12.5, { color: PAPER.sub })}>{a.stamp}</Text>
        {!!a.title && <Text style={cjk(500, 18, { color: PAPER.ink, marginTop: 10, lineHeight: 25 })}>{a.title}</Text>}
        {!!a.rest && <Text selectable style={cjk(400, 14.5, { color: "#4A4F57", marginTop: 10, lineHeight: 22 })}>{a.rest}</Text>}
        {a.tags.length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 14 }}>
            {a.tags.map((x) => <View key={x} style={{ height: 24, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#F1F2F4", justifyContent: "center" }}><Text style={cjk(500, 12, { color: "#3A3F47" })}>#{x}</Text></View>)}
          </View>
        )}
        {(a.pictures.length > 1 || a.others.length > 0) && (
          <>
            <Text style={font(400, 12, { color: PAPER.sub, marginTop: 20, marginBottom: 8 })}>{t.gallery.inNote(a.pictures.length, a.others.length)}</Text>
            {a.pictures.length > 1 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {a.pictures.map((f) => (
                  <Pressable key={f.id} onPress={() => jump(f.id)} accessibilityRole="button" accessibilityLabel={f.name} aria-current={f.id === cur.id}
                    style={[{ width: 60, height: 60, borderRadius: 10, overflow: "hidden", backgroundColor: "#EEF0F2" }, f.id === cur.id && { boxShadow: "0px 0px 0px 2px #1C1F24" }, NO_RING]}>
                    <Picture file={f} variant={f.thumb ? "thumb" : "full"} eager />
                  </Pressable>
                ))}
              </View>
            )}
            <View style={{ gap: 6 }}>{a.others.map((f) => <FileLink key={f.id} file={f} tone={PAPER} />)}</View>
          </>
        )}
      </ScrollView>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 }}>
        <OpenNote v={v} note={note} flex />
        {web ? (
          <Pressable {...({ href: download, hrefAttrs: { download: name, target: "_blank", rel: "noopener noreferrer" } } as object)} disabled={!download} accessibilityRole="link" accessibilityLabel={t.files.download}
            style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#F1F2F4", alignItems: "center", justifyContent: "center", opacity: !download ? 0.4 : pressed ? 0.6 : 1 }, NO_RING]}>
            <Icon name="download" size={19} sw={1.7} color={PAPER.ink} />
          </Pressable>
        ) : (
          <Pressable onPress={onSave} accessibilityRole="button" accessibilityLabel={t.files.download}
            style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 24, backgroundColor: "#F1F2F4", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 }, NO_RING]}>
            <Icon name="download" size={19} sw={1.7} color={PAPER.ink} />
          </Pressable>
        )}
      </View>
    </View>
  )
}

/** phones: the note in one slim dark row under the picture, so the picture keeps the room: its day, time and tag, its
 *  first line, and a small round "Open the note" button at the right. A tap on the words shows all of them (again: two lines) */
function NoteSheet({ v, note, bottom }: { v: Viewing; note: Note; bottom: number }) {
  const { lang, t } = useT()
  const a = useAbout(v, note)
  const H = useWindowDimensions().height
  const [all, setAll] = useState(false)
  useEffect(() => setAll(false), [note.id])
  const line = [a.stamp, a.tags[0] && `#${a.tags[0]}`].filter(Boolean).join(" · ")
  return (
    <View {...({ dataSet: { viewerSheet: note.id } } as object)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 18, paddingRight: 12, paddingTop: 8, paddingBottom: bottom + 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" }}>
      <Pressable onPress={() => setAll((x) => !x)} accessibilityRole="button" aria-expanded={all} style={[{ flex: 1, minWidth: 0 }, NO_RING]}>
        <Text numberOfLines={1} style={inter(400, 12, { color: QUIET })}>{line}</Text>
        {!!a.title && <Text numberOfLines={all ? undefined : 1} style={cjk(500, 15, { color: "#FFFFFF", marginTop: 2, lineHeight: 21 })}>{a.title}</Text>}
        {!!a.rest && all && <ScrollView style={{ maxHeight: H * 0.35, marginTop: 4 }}><Text selectable style={cjk(400, 14, { color: "rgba(255,255,255,0.8)", lineHeight: lang === "zh" ? 22 : 20 })}>{a.rest}</Text></ScrollView>}
      </Pressable>
      <OpenNote v={v} note={note} small />
    </View>
  )
}
