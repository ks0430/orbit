/** a new chat, or one being changed (EV0-142): its picture (a photo, an emoji, a colour), its name, what it shows (tags,
 *  statuses, important), what a note written there gets, whether it is kept at the top. A page of its own on phones, a
 *  sheet on wide screens. A photo is moved and zoomed first (EV0-146): PhotoCrop takes the form's place. Nothing is kept until Save. Deleting a chat deletes the saved view only: the notes stay */
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react"
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { chatGives, faceOf, keepsNew, PICTURE_COLORS, tagFor } from "../../lib/chats"
import { cropRect, sameCrop } from "../../lib/crop"
import { attach, CAN_ATTACH, cropPhoto, dropPhoto, FileError, openPhoto, pick, type Chosen, type Shot } from "../../lib/fileIO"
import { hasFileStore, link } from "../../lib/fileLinks"
import { fileId } from "../../lib/files"
import { KEYBOARD } from "../../lib/keyboard"
import { useT } from "../../lib/lang"
import { oneEmoji } from "../../lib/marks"
import { newId, parseTags } from "../../lib/notes"
import { useStore } from "../../lib/store"
import { CARET, sheetTone } from "../../lib/themes"
import { useViews } from "../../lib/viewState"
import { cleanFilter, isEmpty, MAX_NAME, nextOrder, NO_FILTER, STATUS_PICKS, suggestName, toggleStatus, toggleTag, uniqueName, type Filter, type ViewPicture } from "../../lib/views"
import { useBackCloses } from "../../lib/webHistory"
import { FIT, type Zoom } from "../../lib/zoom"
import { usePhone } from "../compact"
import { Ring } from "../Files"
import { useModalBar } from "../modalBar"
import { useWebKeyboardBox } from "../Screen"
import { Sheet } from "../Sheet"
import { OnTone, useTheme } from "../ThemeProvider"
import { ToastView, useToast } from "../Toast"
import { cjk, NO_RING } from "../theme"
import { useWords } from "../ViewSheets"
import { useChatActions } from "./actions"
import { ChatPicture } from "./ChatPicture"
import { useChats } from "./ChatsData"
import { PhotoCrop } from "./PhotoCrop"
import { softOf } from "./tones"

const web = Platform.OS === "web"
const hook = (k: string, v = "1") => ({ dataSet: { [k]: v } }) as object
const EMOJIS = ["🌊", "🏠", "✅", "💡", "📈", "🌱", "❤️", "📚", "🧳", "🍳", "🏃", "🎵", "🎨", "💼", "💰", "🩺", "🐾", "🎂", "☕️", "🌙", "⭐", "🎬", "🛒", "✍️"]
/** tags shown before "More" */
const FEW = 5

/** `id` = the chat to change; "" = a new one; null = closed. `onDone`: a new chat was made */
export function ChatEdit({ id, onClose, onDone }: { id: string | null; onClose: () => void; onDone: (id: string) => void }) {
  const phone = usePhone()
  const th = useTheme()
  const open = id != null
  const bar = useModalBar(open && phone, th.dark)
  useBackCloses(open, onClose)
  const last = useRef(id)
  if (id != null) last.current = id
  // Esc, the system's back and a tap beside the sheet: out of the photo's crop view first, if that is open
  const inner = useRef<(() => void) | null>(null)
  const leave = () => (inner.current ?? onClose)()
  if (!phone) return <Sheet open={open} onClose={leave} typing over={<ToastView />}>{open && <OnTone tone={sheetTone(th)}><Form key={id} id={id} onClose={onClose} onDone={onDone} inner={inner} /></OnTone>}</Sheet>
  if (!open) return null
  return (
    <Modal visible={!bar.held} onShow={bar.onShow} animationType="slide" onRequestClose={leave} statusBarTranslucent>
      <PhonePage><Form key={id} id={id} onClose={onClose} onDone={onDone} inner={inner} page /><ToastView /></PhonePage>
    </Modal>
  )
}
function PhonePage({ children }: { children: ReactNode }) {
  const th = useTheme()
  const kb = useWebKeyboardBox()
  const page = { flex: 1, backgroundColor: th.page }
  return web ? <View style={[page, kb && { flex: undefined, height: kb.h, marginTop: kb.top }]}>{children}</View> : <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={page}>{children}</KeyboardAvoidingView>
}

export function Switch({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  const th = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={label} hitSlop={10}
      style={[{ width: 44, height: 26, borderRadius: 13, padding: 3, alignItems: on ? "flex-end" : "flex-start", backgroundColor: on ? th.inverse.bg : th.ring }, NO_RING]}>
      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: on ? th.inverse.ink : th.bg }} />
    </Pressable>
  )
}

function Form({ id, onClose, onDone, inner, page }: { id: string; onClose: () => void; onDone: (id: string) => void; /** what closes the crop view while it is open */ inner: RefObject<(() => void) | null>; page?: boolean }) {
  const { t, lang, font } = useT()
  const th = useTheme()
  const s = useStore()
  const vs = useViews()
  const toast = useToast()
  const actions = useChatActions()
  const words = useWords()
  const inset = useSafeAreaInsets()
  const { recent } = useChats()
  const was = vs.views.find((v) => v.id === id)
  const [own] = useState(() => id || newId())
  const [name, setName] = useState(was?.name ?? "")
  const [chosen, setFilter] = useState<Filter>(was?.filter ?? NO_FILTER)
  const [pic, setPic] = useState<ViewPicture | null>(was?.picture ?? null)
  const [pinned, setPinned] = useState(!!was?.pinned)
  const [panel, setPanel] = useState<"emoji" | "color" | null>(null)
  const [all, setAll] = useState(false)
  const [fresh, setFresh] = useState("")
  const [said, setSaid] = useState(false) // Save was tried with nothing chosen
  const [up, setUp] = useState<number | null>(null)
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  // a new chat with nothing chosen yet: a tag by its name, so a name alone is enough
  const auto = useMemo(() => {
    if (was || !isEmpty(chosen)) return null
    const x = tagFor(name)
    return x ? recent.find((r) => r.toLowerCase() === x) ?? x : null
  }, [was, chosen, name, recent])
  const filter = useMemo(() => (auto ? { ...NO_FILTER, tags: [auto] } : chosen), [auto, chosen])
  const label = name.trim() || suggestName(filter, words)
  const chat = { id: own, name: label, filter, picture: pic, pinned }
  const face = faceOf(chat)
  const kind = face.file ? "photo" : panel ?? (face.emoji ? "emoji" : "color")

  // a photo is kept with the account's files (private, like a note's); the demo keeps it while the page is open
  const canPhoto = CAN_ATTACH && (hasFileStore() || s.mode === "demo")
  const work = (name: string, f: (stop: AbortSignal) => Promise<void>) => {
    stop.current?.abort()
    const c = (stop.current = new AbortController())
    setPanel(null)
    setUp(0)
    f(c.signal)
      .catch((e) => {
        if (c.signal.aborted || e?.name === "AbortError") return
        const k = e instanceof FileError ? e.fault : "failed"
        toast(k === "offline" ? t.files.offline : k === "auth" ? t.files.signIn : k === "tooBig" ? t.files.tooBig(name) : k === "setup" ? t.files.notSetUp : t.files.failedPlain(name))
      })
      .finally(() => { if (stop.current === c) { stop.current = null; setUp(null) } })
  }
  const put = async (src: Chosen, stop: AbortSignal) => {
    const file = await attach(src as never, fileId(), setUp, stop)
    if (stop.aborted) return null
    if (!file.type.startsWith("image/")) { toast(t.files.unavailable); return null }
    setPic({ file, color: face.color })
    return file
  }

  // the crop view, in the form's place. `of` = the picture it is about (none: a photo just picked); `at` = the place chosen
  const [crop, setCrop] = useState<{ shot: Shot; from: Zoom; of?: string } | null>(null)
  const at = useRef<Zoom>(FIT)
  /** the whole photo behind a picture cropped in this form, and its place: it can be changed freely until the form closes */
  const kept = useRef<{ id: string; shot: Shot; at: Zoom } | null>(null)
  const shots = useRef<Shot[]>([])
  useEffect(() => () => shots.current.forEach(dropPhoto), [])
  const closeCrop = () => setCrop(null)
  useBackCloses(!!crop, closeCrop)
  useEffect(() => { inner.current = crop ? closeCrop : null; return () => { inner.current = null } }, [crop, inner])
  const openCrop = (shot: Shot, from: Zoom, of?: string) => {
    if (!shots.current.includes(shot)) shots.current.push(shot)
    at.current = from
    setCrop({ shot, from, of })
  }
  const photo = () => pick("photos", (files: Chosen[]) => {
    const src = files[0]
    if (src) work(src.name, async (stop) => {
      const shot = await openPhoto(src as never, src.name).catch(() => null)
      if (stop.aborted) { if (shot) dropPhoto(shot) }
      else if (shot) openCrop(shot, FIT)
      else await put(src, stop) // it cannot be drawn here (a HEIC photo in some browsers): it goes as it is
    })
  })
  const adjust = () => {
    const file = face.file
    if (!file || up != null) return
    if (kept.current?.id === file.id) return openCrop(kept.current.shot, kept.current.at, file.id)
    work(file.name, async (stop) => {
      const shot = await link(file, "full").then((url) => (url ? openPhoto(url, file.name) : null)).catch(() => null)
      if (stop.aborted) { if (shot) dropPhoto(shot) }
      else if (shot) openCrop(shot, FIT, file.id)
      else toast(t.chats.photoUnread)
    })
  }
  const cropped = () => {
    if (!crop) return
    const { shot, from, of } = crop, place = at.current
    closeCrop()
    if (of && sameCrop(place, from)) return // nothing moved: the picture stays the file it is
    work(shot.name, async (stop) => {
      const file = await put(await cropPhoto(shot, cropRect(place, shot)), stop)
      if (file) kept.current = { id: file.id, shot, at: place }
    })
  }

  const ok = !isEmpty(filter) && !!label && up == null
  const save = () => {
    if (up != null) return
    const extra = parseTags(`#${fresh.trim().replace(/^#/, "")}`)[0] // a new tag typed but not taken yet
    const f = cleanFilter(extra && !filter.tags.some((x) => x.toLowerCase() === extra.toLowerCase()) ? { ...(auto ? NO_FILTER : filter), tags: [...(auto ? [] : filter.tags), extra] } : filter)
    if (isEmpty(f)) return setSaid(true)
    const called = (name.trim() || suggestName(f, words)).slice(0, MAX_NAME)
    if (was) {
      vs.update(was.id, { name: called, filter: f, ...(pic || was.picture !== undefined ? { picture: pic } : {}), ...(pinned !== !!was.pinned ? { pinned } : {}) })
      return onClose()
    }
    s.putViews([{ id: own, name: uniqueName(called, s.views), filter: f, order: nextOrder(s.views), updated: Date.now(), ...(pic ? { picture: pic } : {}), ...(pinned ? { pinned } : {}) }])
    onDone(own)
  }
  const remove = () => {
    if (!was) return
    onClose()
    actions.remove(was.id)
  }

  const chip = (key: string, text: string, on: boolean, press: () => void, role: "radio" | "checkbox" | "button" = "checkbox", dashed = false) => (
    <Pressable key={key} onPress={press} accessibilityRole={role} accessibilityState={role === "button" ? undefined : { checked: on }} accessibilityLabel={text} {...hook("chip", key)} {...({ "aria-checked": role === "button" ? undefined : on } as object)}
      style={({ pressed }) => [{ maxWidth: 240, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: on ? th.inverse.bg : dashed ? undefined : softOf(th), opacity: pressed ? 0.6 : 1 }, NO_RING]}>
      <Text numberOfLines={1} style={cjk(500, 14.5, { color: on ? th.inverse.ink : th.ink, lineHeight: 20 })}>{text}</Text>
    </Pressable>
  )
  const head = (x: string) => <Text style={font(400, 12.5, { color: th.sub, marginTop: 24, marginBottom: 9 })}>{x}</Text>
  const row = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const
  const tags = [...filter.tags, ...recent.filter((x) => !filter.tags.some((y) => y.toLowerCase() === x.toLowerCase()))]
  const shown = all ? tags : tags.slice(0, Math.max(FEW, filter.tags.length))
  const takeFresh = () => {
    const x = parseTags(`#${fresh.trim().replace(/^#/, "")}`)[0]
    setFresh("")
    if (x && !chosen.tags.some((y) => y.toLowerCase() === x.toLowerCase())) setFilter({ ...chosen, tags: [...chosen.tags, x] })
  }
  const g = chatGives(filter)
  const got = [...g.tags.map((x) => `#${x}`), g.status && `“${t.status[g.status]}”`, g.star && `★ ${t.important}`].filter(Boolean).join(" · ")
  const note = isEmpty(filter) ? t.chats.needs : !keepsNew(filter) ? t.chats.givesNot : got ? t.chats.gives(got) : t.chats.givesPlain
  const textBtn = (x: string, press: () => void, strong: boolean, h: string, off = false) => (
    <Pressable onPress={press} accessibilityRole="button" accessibilityState={{ disabled: off }} hitSlop={10} {...hook("editbtn", h)} style={({ pressed }) => [{ minWidth: 64, opacity: off ? 0.4 : pressed ? 0.5 : 1, alignItems: strong ? "flex-end" : "flex-start" }, NO_RING]}>
      <Text style={font(strong ? 600 : 400, 16, { color: strong ? th.ink : th.sub, lineHeight: 24 })}>{x}</Text>
    </Pressable>
  )
  const field = [cjk(400, 16, { color: th.ink }), { outlineStyle: "none", padding: 0 } as any]
  const top = (title: string, left: ReactNode, right: ReactNode) => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: page ? inset.top + 16 : 0, paddingHorizontal: page ? 18 : 0, paddingBottom: page ? 8 : 0 }}>
      {left}
      <Text accessibilityRole="header" style={font(600, 16.5, { color: th.ink, lineHeight: 24 })}>{title}</Text>
      {right}
    </View>
  )
  if (crop) return <>{top(t.chats.moveZoom, textBtn(t.cancel, closeCrop, false, "cropcancel"), textBtn(t.done, cropped, true, "cropdone"))}<PhotoCrop key={crop.shot.uri} shot={crop.shot} at={at} page={page} /></>
  const bar = top(was ? t.chats.editChat : t.chats.newChat, textBtn(t.cancel, onClose, false, "cancel"), textBtn(t.save, save, true, "save", !ok && !fresh.trim()))
  const canAdjust = canPhoto && !!face.file
  const body = (
    <View {...hook("chatedit", was ? was.id : "new")}>
      <View style={{ alignItems: "center", marginTop: page ? 18 : 24 }}>
        <Pressable onPress={adjust} disabled={!canAdjust || up != null} accessible accessibilityRole={canAdjust ? "button" : "image"} accessibilityLabel={canAdjust ? `${t.chats.pictureOf(label || t.chats.newChat)}, ${t.chats.moveZoom}` : t.chats.pictureOf(label || t.chats.newChat)} {...hook("editpicture")}
          style={({ pressed }) => [{ alignItems: "center", opacity: pressed ? 0.7 : 1 }, NO_RING]}>
          <ChatPicture chat={chat} size={92} />
          {up != null && <View style={{ position: "absolute", top: 0, width: 92, height: 92, borderRadius: 46, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" }}><Ring p={up} size={34} color="#FFFFFF" track="rgba(255,255,255,0.35)" /></View>}
          {canAdjust && <Text style={font(400, 12.5, { color: th.sub, marginTop: 8, lineHeight: 18 })}>{t.chats.moveZoom}</Text>}
        </Pressable>
        <View accessibilityRole="radiogroup" style={[row, { marginTop: 14, justifyContent: "center" }]}>
          {canPhoto && chip("photo", t.chats.photoTab, kind === "photo", photo, "radio")}
          {chip("emoji", t.chats.emojiTab, kind === "emoji", () => setPanel((x) => (x === "emoji" ? null : "emoji")), "radio")}
          {chip("color", t.chats.colourTab, kind === "color", () => setPanel((x) => (x === "color" ? null : "color")), "radio")}
        </View>
        {panel === "emoji" && (
          <View style={{ marginTop: 14, alignItems: "center", gap: 10 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", maxWidth: 352 }}>
              <Pressable onPress={() => setPic({ color: face.color })} accessibilityRole="button" accessibilityLabel={t.chats.letter} {...hook("emoji", "letter")} style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Text style={cjk(600, 19, { color: th.ink })}>{face.letter}</Text>
              </Pressable>
              {EMOJIS.map((e) => (
                <Pressable key={e} onPress={() => setPic({ emoji: e, color: face.color })} accessibilityRole="button" accessibilityLabel={e} {...hook("emoji", e)} style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: face.emoji === e ? softOf(th) : undefined, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  <Text style={{ fontSize: 23, lineHeight: 30 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput {...KEYBOARD} value="" onChangeText={(x) => { const e = oneEmoji(x.trim()); if (e) setPic({ emoji: e, color: face.color }) }} placeholder={t.chats.typeEmoji} placeholderTextColor={th.sub} accessibilityLabel={t.chats.typeEmoji}
              style={[cjk(400, 14, { color: th.ink, textAlign: "center" }), { width: 220, borderRadius: 18, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: softOf(th), outlineStyle: "none" } as any]} />
          </View>
        )}
        {panel === "color" && (
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 12, marginTop: 16, maxWidth: 260 }}>
            {PICTURE_COLORS.map((c) => (
              <Pressable key={c} onPress={() => setPic({ ...(face.emoji ? { emoji: face.emoji } : {}), color: c })} accessibilityRole="radio" accessibilityState={{ checked: face.color === c }} accessibilityLabel={t.chats.colourN(c)} {...hook("swatch", c)}
                style={[{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, boxShadow: face.color === c ? `0px 0px 0px 2px ${th.bg}, 0px 0px 0px 3.5px ${th.ink}` : `0px 0px 0px 1px ${th.hair}` }, NO_RING]} />
            ))}
          </View>
        )}
      </View>

      {head(t.chats.name)}
      <View style={{ borderRadius: 14, paddingHorizontal: 15, paddingVertical: 13, backgroundColor: softOf(th) }}>
        <TextInput {...KEYBOARD} value={name} onChangeText={setName} maxLength={MAX_NAME} placeholder={was ? suggestName(filter, words) : t.chats.namePlaceholder} placeholderTextColor={th.sub} selectionColor={web ? undefined : CARET} accessibilityLabel={t.chats.name} returnKeyType="done" {...hook("chatname")} style={field} />
      </View>

      {head(t.chats.shows)}
      <View style={row}>
        {shown.map((x) => chip(`#${x}`, `#${x}`, filter.tags.some((y) => y.toLowerCase() === x.toLowerCase()), () => { setSaid(false); setFilter(auto === x ? { ...NO_FILTER, tags: [x] } : toggleTag(chosen, x)) }))}
        {(tags.length > shown.length || all) && chip("more", all ? t.chats.fewer : t.chats.more, false, () => setAll(!all), "button")}
        {(all || tags.length <= FEW) && (
          <View style={{ flexDirection: "row", alignItems: "center", borderRadius: 18, height: 36, paddingHorizontal: 13, borderWidth: 1, borderStyle: "dashed", borderColor: th.ring }}>
            <Text style={cjk(500, 14.5, { color: th.sub })}>#</Text>
            <TextInput {...KEYBOARD} value={fresh} onChangeText={(x) => (/\s$/.test(x) && x.trim() ? takeFresh() : setFresh(x.trimStart()))} onSubmitEditing={takeFresh} onBlur={() => fresh.trim() && takeFresh()} placeholder={t.chats.newTag} placeholderTextColor={th.sub} autoCapitalize="none" autoCorrect={false} accessibilityLabel={t.chats.newTag} {...hook("newtag")}
              style={[cjk(500, 14.5, { color: th.ink }), { width: 92, padding: 0, outlineStyle: "none" } as any]} />
          </View>
        )}
      </View>
      <View style={[row, { marginTop: 10 }]}>
        {STATUS_PICKS.filter((x) => x !== "none" || chosen.statuses.includes("none")).map((x) => chip(x, x === "none" ? words.none : t.status[x], filter.statuses.includes(x), () => { setSaid(false); setFilter(toggleStatus(chosen, x)) }))}
        {chip("star", `★ ${t.important}`, filter.star, () => { setSaid(false); setFilter({ ...chosen, star: !chosen.star }) })}
      </View>
      <Text {...hook("gives")} accessibilityLiveRegion="polite" style={font(400, 13.5, { color: said && isEmpty(filter) ? th.danger : th.sub, marginTop: 12, lineHeight: 19 })}>{note}</Text>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderBottomWidth: was ? 1 : 0, borderColor: th.hair, marginTop: 22, paddingVertical: 14 }}>
        <Text style={font(400, 16, { color: th.ink })}>{t.chats.keepTop}</Text>
        <Switch on={pinned} onPress={() => setPinned(!pinned)} label={t.chats.keepTop} />
      </View>
      {was && (
        <Pressable onPress={remove} accessibilityRole="button" {...hook("editbtn", "delete")} style={({ pressed }) => [{ paddingVertical: 15, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(400, 16, { color: th.danger })}>{t.chats.remove}<Text style={font(400, 13.5, { color: th.sub })}>{lang === "zh" ? "" : " "}{t.chats.notesStay}</Text></Text>
        </Pressable>
      )}
    </View>
  )
  if (!page) return <>{bar}{body}</>
  return <>{bar}<ScrollView {...hook("scroller")} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: inset.bottom + 30 }}>{body}</ScrollView></>
}
