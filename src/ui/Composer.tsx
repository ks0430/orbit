import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance, type ViewStyle } from "react-native"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { addLink, applyEdit, isMark, newLine, newLineTyped, pasteBlocks, pasteUrl, SLASH, slashAtCursor, slashEdit, slashExact, slashFilter, slashMarkEdit, slashSpaceTyped, toggleList, toggleMark, type Edit, type SlashItem, type SlashMark } from "../lib/compose"
import { CAN_ATTACH, pick as pickFiles, readyPickers } from "../lib/fileIO"
import { hasFileStore } from "../lib/fileLinks"
import { htmlToMd } from "../lib/htmlToMd"
import { STRINGS } from "../lib/i18n"
import { STATUS_PHASE } from "../lib/moon"
import { tagAtCursor, type Status } from "../lib/notes"
import { prefs } from "../lib/prefs"
import { pasteRaw, rememberCopy, typed, unmark } from "../lib/rawHash"
import { inFence, isBareMarker, RAW } from "../lib/rich"
import { useRichEditor } from "../lib/richPref"
import { useStore } from "../lib/store"
import { alpha, CARET, chipOn, statusOn } from "../lib/themes"
import { AttachSheet, DropVeil, useFileDrop, usePasteFiles, type Attachments } from "./Attach"
import { useDims } from "./compact"
import { Enter } from "./Enter"
import { Ring, WaitingFiles } from "./Files"
import { Glass } from "./Glass"
import { Icon, Phase, type IconName } from "./Icon"
import type { RichField } from "./RichField"
import type { RichCaret, RichFieldHandle } from "./RichField.types"
import { SLASH_HINT, SLASH_MAX_H, SLASH_W, sepAfter, SlashIcon, SlashList } from "./SlashMenu"
import { tip } from "./NoteTray"
import { TagChip } from "./TagChip"
import { OnTone, useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"
import { cjk, EDGE, inter, NO_RING } from "./theme"
import { KEYBOARD } from "../lib/keyboard"

// a fine pointer (mouse/trackpad) = desktop browser with a keyboard
const KEYBOARD_ENTER_SENDS = Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches

// iOS/Android: a multiline input sizes itself to its text between these bounds (grows and shrinks back). Driving
// height from onContentSizeChange never shrank: the reported content size stays at the input's current height.
const NATIVE_H = { minHeight: 22, maxHeight: 132 }

type Format = "bold" | "italic" | "bullet" | "number" | "check" | "link"
/** bold, italic and the numbered list are drawn as letters */
const FORMATS: [Format, IconName | null][] = [["bold", null], ["italic", null], ["bullet", "list"], ["number", null], ["check", "check"], ["link", "link"]]
const formatEdit = (f: Format, t: string, a: number, b: number): Edit =>
  f === "bold" ? toggleMark(t, a, b, "**") : f === "italic" ? toggleMark(t, a, b, "*") : f === "link" ? addLink(t, a, b) : toggleList(t, a, b, f)

const isWeb = Platform.OS === "web"
// Macs: only Cmd (there Ctrl+B / Ctrl+K move the cursor / delete to the end of the line); elsewhere Ctrl
const MAC = isWeb && typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform)
// web: a mouse down / tap on a format button must not take the focus (and the selection) away from the text
const KEEP_FOCUS = isWeb ? ({ onMouseDown: (e: any) => e.preventDefault(), tabIndex: -1 } as object) : null

/** a "/" command is found by its name in either language */
const SLASH_NAMES = Object.fromEntries(SLASH.map((s) => [s.kind, [STRINGS.en.slash[s.kind], STRINGS.zh.slash[s.kind]]])) as Record<SlashItem, string[]>
const NONE: SlashItem[] = []
const COMPOSER = { dataSet: { composer: "1" } } as object
/** the rich box before it has said where the cursor is */
const NO_CARET: RichCaret = { before: "", after: "", collapsed: true, atom: true }

/** the bottom of the page: a hairline, "Write a thought…" and the round send button; #tag suggestions or (behind "Aa",
 *  which shows while writing) the format row above the text. "/" opens the formats as a small list above the box (wide
 *  screens) or as pills in that row (phones). The text is the note's Markdown as it is stored.
 *  Web, with the "Rich writing box" switch on: the field is ui/RichField (an editor that shows the Markdown as it is
 *  typed); it is loaded only then, and until it is there the plain field shows. `value` stays the same Markdown.
 *  Web: a paperclip at the left attaches files (phones: a sheet with Photos · Take a photo · File; wide screens: the
 *  file chooser), and so do a picture pasted into the box and files dropped on the page. They wait above the words
 *  (ui/Files: WaitingFiles) and the note is sent once they have all gone up; a note may be files alone. */
export function Composer({ value, onChange, onSend, tags, editing, onCancelEdit, autoTags = [], autoStatus, autoStar, onUndo, attach, look, reminder, pad }: {
  value: string
  onChange: (s: string) => void
  /** extra: the filter's tags to append to this new note (minus the ones × removed for this message) */
  onSend: (extra: string[], more?: { status?: Status; star?: boolean }) => void
  tags: string[]
  /** while a tag filter is on: these tags are added to every new note ("adds Orbit × 灵感 ×") */
  autoTags?: string[]
  /** while the filter shows one status (To do): every new note gets it; Important only: every new note is important.
   *  Shown and skipped like the tags */
  autoStatus?: Status
  autoStar?: boolean
  editing?: boolean
  onCancelEdit?: () => void
  /** phones: a button that undoes the last change to the notes; away while there are words here, so it is not taken for theirs */
  onUndo?: () => void
  /** the files chosen for this note (ui/Attach: useAttachments) */
  attach?: Attachments
  /** a chat's writing box (EV0-142): "line" = the clip, one rounded line and the send button; "wide" = a box of two lines
   *  with the tools under the words. What the chat gives a note by itself is not said again on every note */
  look?: "line" | "wide"
  /** the reminder this note gets: its words once it is set, a tap on the bell, × on its chip */
  reminder?: { label: string | null; open: () => void; clear: () => void }
  /** `look`: the margin at each side */
  pad?: number
}) {
  const bottom = useSafeAreaInsets().bottom
  const { phone: compact, short, w: winW, h: winH } = useDims()
  const page = useTheme(), { classic } = page
  const th = classic ? { ...page, ...classic.panel } : look && page.bgMode === "photo" && page.surface !== "glass" ? { ...page, ...page.softTone } : page // the words stand on the pill
  const glass = th.surface === "glass"
  const [focused, setFocused] = useState(false)
  const { t: tr, font } = useT()
  const [sel, setSel] = useState({ start: value.length, end: value.length })
  const [h, setH] = useState(22)
  const maxH = compact ? 132 : 260 // long notes get more room on a wide screen
  const [formats, setFormats] = useState(false)
  useEffect(() => { prefs.get("formatRow").then((v) => setFormats(v === "1")) }, [])
  const input = useRef<TextInputInstance>(null)
  // ---- the rich box (web, behind its switch): loaded when the switch is on, the plain field until then ----
  const richOn = useRichEditor()
  const [Rich, setRich] = useState<typeof RichField | null>(null)
  useEffect(() => {
    if (!richOn || !isWeb) return
    let gone = false
    import("./RichField").then((m) => { if (!gone) setRich(() => m.RichField) }).catch(() => {})
    return () => { gone = true }
  }, [richOn])
  const rich = richOn && !!Rich
  const box = useRef<RichFieldHandle>(null)
  const [rc, setRc] = useState(NO_CARET) // the rich box's cursor: the words of its line before and after it
  const store = useStore()
  /** the tags with a colour of their own, for the chips in the rich box */
  const chipCss = useMemo(() => {
    const out: Record<string, { fill: string; text: string }> = {}
    if (rich) for (const [t, st] of Object.entries(store.tags)) if (st.color && /^#[0-9a-f]{6}$/i.test(st.color)) out[t] = chipOn(st.color, th)
    return out
  }, [rich, store.tags, th.bg, th.ink, th.dark]) // eslint-disable-line react-hooks/exhaustive-deps
  // auto tags left off the current message; they come back after sending or when the filter changes
  const [skip, setSkip] = useState<string[]>([])
  const autoKey = autoTags.join("\n")
  useEffect(() => setSkip([]), [autoKey])
  const adds = editing ? [] : autoTags.filter((t) => !skip.includes(t))
  const [skipMore, setSkipMore] = useState<{ status?: boolean; star?: boolean }>({})
  useEffect(() => setSkipMore({}), [autoStatus, autoStar])
  // a status / Important picked with "/" (EV0-132): one status at a time, Important beside it; it wins over the filter's.
  // Editing too: it is set on the note when it is saved (nothing picked = the note's own status stays)
  const [mark, setMark] = useState<{ status?: Status; star?: boolean }>({})
  useEffect(() => setMark({}), [editing])
  const pickMark = (k: SlashMark) => setMark((m) => (k === "star" ? { ...m, star: true } : { ...m, status: k }))
  const autoSt = editing || skipMore.status ? undefined : autoStatus
  const autoSr = !editing && !skipMore.star && !!autoStar
  const addStatus = mark.status ?? autoSt
  const addStar = !!mark.star || autoSr
  const autoShown = !look && (adds.length > 0 || (!!autoSt && !mark.status) || (autoSr && !mark.star))
  const picked = !!mark.status || !!mark.star || !!(!editing && reminder?.label)
  const anyAdds = autoShown || picked
  // ---- files (web) ----
  const toast = useToast()
  const canAttach = CAN_ATTACH && !!attach
  const waiting = attach?.items ?? [], uploading = !!attach?.busy
  const [attachMenu, setAttachMenu] = useState(false)
  useEffect(() => { if (canAttach) readyPickers() }, [canAttach])
  const addFiles = attach?.add ?? (() => 0)
  usePasteFiles(canAttach, addFiles)
  const dropping = useFileDrop(canAttach, addFiles)
  const send = () => {
    if (attach?.failed) return toast(tr.files.fixFirst) // nothing is left behind unsaid
    onSend(adds, { status: addStatus, star: addStar })
    setSkip([])
    setSkipMore({})
    setMark({})
  }
  // web: the browser's scrollHeight never drops below the current height, so measure at 0px each time
  // (otherwise the field grows with Enter but never shrinks back when lines are deleted)
  useLayoutEffect(() => {
    if (Platform.OS !== "web") return
    const el = input.current as unknown as HTMLTextAreaElement | null
    if (!el || !el.style) return
    const prev = el.style.height
    el.style.height = "0px"
    const sh = el.scrollHeight
    el.style.height = prev
    setH(Math.min(maxH, Math.max(22, sh)))
  }, [value, maxH])
  // the selection event can lag one keystroke behind the text: typing at the end counts as the end
  const cursor = sel.start >= value.length - 1 ? value.length : sel.start
  const typing = !rich ? tagAtCursor(value, cursor) : rc.collapsed && !rc.atom ? tagAtCursor(rc.before, rc.before.length) : null
  const q = typing?.query.toLowerCase() ?? ""
  const sugg = typing ? tags.filter((t) => t.toLowerCase().startsWith(q) && t.toLowerCase() !== q).slice(0, 6) : []

  // ---- "/" commands ----
  const [composing, setComposing] = useState(false) // an IME is at work (web)
  const [shut, setShut] = useState<number | null>(null) // Esc: the / at this place stays closed
  const [act, setAct] = useState({ key: "", i: 0 }) // the keyboard's row, for this /word
  const ta = isWeb ? (input.current as unknown as HTMLTextAreaElement | null) : null
  // web: the field's own cursor when it is in step with the text (the selection event comes a moment later)
  const live = !!ta && ta.value === value && typeof ta.selectionStart === "number" && document.activeElement === (ta as unknown as Element)
  const slashAt = rich ? (rc.collapsed && !rc.atom ? slashAtCursor(rc.before, rc.before.length) : null)
    : (live ? ta!.selectionStart === ta!.selectionEnd : sel.start === sel.end) ? slashAtCursor(value, live ? ta!.selectionStart : cursor) : null
  const slash = composing ? null : slashAt
  // the / is gone: the next one starts afresh (open, on its first row)
  useEffect(() => { if (!slashAt) { setShut(null); setAct({ key: "", i: 0 }) } }, [!slashAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const cmds = slash && shut !== slash.start ? slashFilter(slash.query, SLASH_NAMES) : NONE
  const slashKey = slash ? `${slash.start}/${slash.query}` : ""
  const list = isWeb && !compact // a list above the box; else pills in the row
  const menu = list && focused ? cmds : NONE
  const pills = list ? NONE : cmds
  /** arrows + Enter / Tab pick from the list, and from the pills where Enter would send */
  const keys = list ? menu.length > 0 : KEYBOARD_ENTER_SENDS && pills.length > 0
  const on = act.key === slashKey ? Math.min(act.i, cmds.length - 1) : 0
  // a new tag is made by typing its name: say so, quietly, after the existing ones
  const fresh = typing ? typing.query.replace(/[.\-]+$/, "") : ""
  const tagHint = !typing || pills.length ? null : !typing.query ? (sugg.length ? tr.newTagOr : tr.newTagType) : fresh && !tags.some((t) => t.toLowerCase() === fresh.toLowerCase()) ? tr.newTagNamed(fresh) : null

  // ---- edits made for the writer (list items, bold, links, paste) ----
  const pending = useRef<{ start: number; end: number } | null>(null) // select this once the new text is in
  const applying = useRef(false)
  const area = () => (isWeb ? (input.current as unknown as HTMLTextAreaElement | null) : null)
  const select = (p: { start: number; end: number }) => {
    const el = area()
    if (el) el.setSelectionRange(p.start, p.end)
    else input.current?.setSelection?.(p.start, p.end)
    setSel(p)
  }
  useLayoutEffect(() => {
    const p = pending.current
    pending.current = null
    if (p) select(p)
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  /** the text and selection as they are now */
  const now = () => {
    const el = area()
    return el ? { text: el.value, start: el.selectionStart, end: el.selectionEnd } : { text: value, start: sel.start === sel.end ? cursor : sel.start, end: sel.start === sel.end ? cursor : Math.min(sel.end, value.length) }
  }
  const apply = (text: string, e: Edit) => {
    const next = applyEdit(text, e)
    const p = { start: e.start, end: e.end }
    const el = area()
    if (next === text) return select(p)
    if (el) {
      // as if typed, so the browser's undo (Cmd/Ctrl+Z) keeps working
      el.focus()
      el.setSelectionRange(e.from, e.to)
      applying.current = true
      pending.current = p // before the edit: React may render inside it, and a leftover would move the cursor at the next key
      try {
        if (e.insert.length < 20000) document.execCommand(e.insert ? "insertText" : "delete", false, e.insert)
        if (el.value !== next) {
          el.setSelectionRange(0, 0)
          el.setRangeText(next, 0, el.value.length, "end")
          el.dispatchEvent(new Event("input", { bubbles: true }))
        }
      } finally { applying.current = false }
      select(p)
      return
    }
    pending.current = p
    onChange(next)
  }
  const onText = (next: string) => {
    // phones (and keyboards without a usable Enter key event): a new line typed in a list continues it
    const e = applying.current ? null : newLineTyped(value, next, sel)
    if (e) {
      pending.current = { start: e.start, end: e.end }
      return onChange(applyEdit(value, e))
    }
    // phones: "/done" and a space = Done picked (web keyboards: onKey, before the space goes in)
    const sp = applying.current || composing ? null : slashSpaceTyped(value, next, SLASH_NAMES)
    if (sp) {
      pickMark(sp.mark)
      pending.current = { start: sp.edit.start, end: sp.edit.end }
      return onChange(applyEdit(next, sp.edit))
    }
    const fix = applying.current ? null : typed(value, next)
    if (fix) pending.current = { start: fix.cursor, end: fix.cursor }
    onChange(fix ? fix.text : next)
  }
  const format = (f: Format) => {
    if (rich) return box.current?.format(f)
    const { text, start, end } = now()
    apply(text, formatEdit(f, text, start, end))
    if (!isWeb) input.current?.focus()
  }
  const toggleFormats = () => { setFormats(!formats); prefs.set("formatRow", formats ? null : "1") }
  const choose = (kind: SlashItem) => {
    if (isMark(kind)) {
      // the "/word" goes, the mark waits as a chip above the words
      if (rich) {
        if (!slashAt) return
        const gap = (slashAt.start === 0 || /\s/.test(rc.before[slashAt.start - 1])) && /^[ \t\u00a0]/.test(rc.after) ? 1 : 0
        box.current?.replaceAround(rc.before.length - slashAt.start, gap, "")
      } else {
        const { text, start } = now()
        const at = slashAtCursor(text, start)
        if (!at) return
        apply(text, slashMarkEdit(text, at.start, start))
      }
      pickMark(kind)
      if (!isWeb) input.current?.focus()
      return
    }
    if (rich) { if (slashAt) box.current?.slash(kind, rc.before.length - slashAt.start); return }
    const { text, start } = now()
    const at = slashAtCursor(text, start)
    if (!at) return
    apply(text, slashEdit(text, at.start, start, kind))
    if (!isWeb) input.current?.focus()
  }
  // the rich box on a touch screen (no usable key event): a space typed just after a mark's "/word" picks it
  const richBefore = useRef("")
  useEffect(() => {
    const was = richBefore.current
    richBefore.current = rc.before
    if (!rich || composing || !rc.collapsed || rc.atom || !/[ \u00a0]$/.test(rc.before) || rc.before.slice(0, -1) !== was) return
    const at = slashAtCursor(was, was.length), k = at && slashExact(at.query, SLASH_NAMES)
    if (!at || !k) return
    box.current?.replaceAround(rc.before.length - at.start, 0, "")
    pickMark(k)
  }, [rc]) // eslint-disable-line react-hooks/exhaustive-deps
  // phones with a keyboard: the pill the arrows are on stays in sight
  const rowScroll = useRef<ScrollViewInstance>(null), pillX = useRef<Partial<Record<SlashItem, number>>>({})
  const onPill = keys && !list ? pills[on] : undefined
  useEffect(() => {
    const x = onPill && pillX.current[onPill]
    if (typeof x === "number") rowScroll.current?.scrollTo({ x: Math.max(0, x - 60), animated: true })
  }, [onPill])

  // web paste: a URL over selected words = a link; rich text with real structure = this Markdown; else the plain text.
  // A pasted # stays text, it never makes a tag (rawHash.ts)
  const onPaste = useRef<(e: ClipboardEvent) => void>(() => {})
  onPaste.current = (ev) => {
    const d = ev.clipboardData
    if (!d) return
    const { text, start, end } = now()
    const words = d.getData("text/plain")
    let e = pasteUrl(text, start, end, words)
    if (!e && !inFence(text, start) && !Array.from(d.types).some((t) => /vscode|jetbrains/i.test(t))) {
      const md = htmlToMd(d.getData("text/html"))
      if (md && md !== words.trim()) e = pasteBlocks(text, start, end, md)
    }
    if (!e && words.includes("#")) {
      const insert = words.replace(/\r\n?/g, "\n"), c = start + insert.length
      e = { from: start, to: end, insert, start: c, end: c }
    }
    if (!e) return
    ev.preventDefault()
    apply(text, pasteRaw(text, e))
  }
  // web copy (here or from the notes): without the invisible marks; pasted back here, tags stay tags
  const onCopy = useRef<(e: ClipboardEvent) => void>(() => {})
  onCopy.current = (ev) => {
    if (ev.defaultPrevented) return // the rich box put its own Markdown there
    const { text, start, end } = now()
    const mine = document.activeElement === (area() as unknown as Element) && start !== end
    const words = mine ? text.slice(start, end) : String(window.getSelection?.() ?? "")
    if (mine) rememberCopy(words)
    if (!words.includes(RAW) || !ev.clipboardData) return
    ev.clipboardData.setData("text/plain", unmark(words))
    ev.preventDefault()
    if (mine && ev.type === "cut") apply(text, { from: start, to: end, insert: "", start, end: start })
  }
  useEffect(() => {
    const el = area() // the plain field (the rich box listens for itself)
    if (!isWeb || (!rich && !el?.addEventListener)) return
    const f = (e: Event) => onPaste.current(e as ClipboardEvent)
    const g = (e: Event) => onCopy.current(e as ClipboardEvent)
    const c0 = () => setComposing(true), c1 = () => setComposing(false)
    el?.addEventListener("paste", f)
    el?.addEventListener("compositionstart", c0)
    el?.addEventListener("compositionend", c1)
    document.addEventListener("copy", g)
    document.addEventListener("cut", g)
    return () => {
      el?.removeEventListener("paste", f)
      el?.removeEventListener("compositionstart", c0)
      el?.removeEventListener("compositionend", c1)
      document.removeEventListener("copy", g)
      document.removeEventListener("cut", g)
    }
  }, [rich]) // eslint-disable-line react-hooks/exhaustive-deps

  /** with a keyboard: a small "Tab" beside the tag that Tab will fill in */
  const tabKey = KEYBOARD_ENTER_SENDS ? <Text style={font(500, 10, { color: th.sub, marginLeft: 6, letterSpacing: 0.2 })}>Tab</Text> : null
  const pick = (t: string) => {
    if (!typing) return
    if (rich) return box.current?.replaceAround(rc.before.length - typing.start, rc.after.match(/^[^\s]*[ \t]*/)![0].length, `#${t} `)
    const rest = value.slice(cursor).match(/^[^\s]*[ \t]*/)![0].length // the rest of the word being typed
    const c = typing.start + t.length + 2
    apply(value, { from: typing.start, to: cursor + rest, insert: `#${t} `, start: c, end: c })
    input.current?.focus()
  }
  // the rich box shows a marker just typed ("- ") as an empty item: that alone is nothing to send
  const hasWords = rich ? value.split("\n").some((l) => l.trim() && !isBareMarker(l)) : value.trim().length > 0
  // a note may be files alone; it waits for the ones still going up
  const canSend = (hasWords || waiting.some((w) => w.state === "ready")) && !uploading
  const writing = focused || hasWords || waiting.length > 0 || !!editing
  /** the format buttons: not while tags or commands are offered there */
  const fmt = formats && sugg.length === 0 && pills.length === 0 && !tagHint
  const row = editing || sugg.length > 0 || pills.length > 0 || !!tagHint || (formats && writing)
  const aa = (
    <Pressable onPress={toggleFormats} accessibilityRole="button" accessibilityLabel={tr.format.toggle} accessibilityState={{ expanded: formats }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 8 }} {...KEEP_FOCUS}
      style={({ pressed }) => [{ justifyContent: "center", opacity: pressed ? 0.4 : 1 }, NO_RING]}>
      <Text selectable={false} style={inter(500, 13, { color: formats ? th.ink : th.sub })}>Aa</Text>
    </Pressable>
  )
  /** phones: undo and "Aa" never sit together beside the field, so it keeps room for its placeholder on one line
   *  (EV0-103). Undo is offered only while the field is empty; "Aa" comes back with the first letter typed ("/" opens
   *  the formats as ever). The smallest phones (< 360 wide) also get slightly tighter buttons */
  const oneOf = compact, narrow = compact && winW < 360
  const undo = onUndo && !value && !editing && (
    <Pressable onPress={onUndo} accessibilityRole="button" accessibilityLabel={tr.undoLast} hitSlop={{ top: 4, bottom: 4 }} {...KEEP_FOCUS}
      style={({ pressed }) => [{ width: narrow ? 32 : 40, height: compact && classic ? 38 : 36, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.4 : 1 }, NO_RING]}>
      <Icon name="undo" size={18} color={th.sub} />
    </Pressable>
  )
  // ---- files: the paperclip, the ones waiting, the send button while they go up ----
  const openAttach = () => {
    if (hasFileStore() && typeof navigator !== "undefined" && navigator.onLine === false) return toast(tr.files.offline)
    if (!compact) return pickFiles("file", addFiles)
    // the keyboard goes, the sheet has the screen (`document` is web only: touching it in the apps crashed them, EV0-113)
    if (isWeb) (document.activeElement as HTMLElement | null)?.blur?.()
    else Keyboard.dismiss()
    setAttachMenu(true)
  }
  /** `out` = how far it hangs into the box's own padding at the left */
  const clip = (size: number, gap: number, out = 0) => canAttach && (
    <Pressable onPress={openAttach} accessibilityRole="button" accessibilityLabel={tr.files.attach} aria-haspopup={compact ? "dialog" : undefined} hitSlop={4} {...KEEP_FOCUS} {...({ dataSet: { attach: "1" } } as object)}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, marginLeft: -out, marginRight: gap, alignItems: "center", justifyContent: "center", backgroundColor: alpha(th.ink, th.dark ? 0.1 : 0.06), opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Icon name="clip" size={17} sw={1.6} color={th.ink} />
    </Pressable>
  )
  const waitRow = canAttach && waiting.length > 0 && (
    <WaitingFiles items={waiting} onRemove={attach!.remove} onRetry={attach!.retry} tone={th} note={hasFileStore() ? undefined : tr.files.deviceOnly} />
  )
  const sendLabel = uploading ? tr.files.waiting : editing ? tr.save : tr.send
  const sendIcon = (size: number, color: string, sw: number) => (uploading
    ? <Ring p={attach!.p} size={size + 5} color={color} track={alpha(color, 0.3)} sw={2} />
    : <Icon name={editing ? "check" : "up"} size={size} color={color} sw={sw} />)
  const extras = canAttach && (
    <>
      <AttachSheet open={attachMenu} onClose={() => setAttachMenu(false)} onPick={(k) => pickFiles(k, addFiles)} />
      <DropVeil on={dropping} />
    </>
  )
  const letter = (f: Format, k = 16) => (
    <Text selectable={false} style={f === "bold" ? inter(700, k, { color: th.ink }) : f === "italic" ? inter(500, k, { color: th.ink, fontStyle: "italic" }) : inter(500, k - 2.5, { color: th.ink })}>{f === "bold" ? "B" : f === "italic" ? "I" : "1."}</Text>
  )
  /** a status / Important this note gets: the filter's (`mine` = false) or one picked with "/" (in its own colour, outlined).
   *  × leaves it off this note */
  const more = (key: "status" | "star", label: string, icon: IconName | Status, mine = false) => {
    const st = icon === "todo" || icon === "doing" || icon === "done" ? icon : null
    const c = mine && st ? statusOn(st, th) : null
    const off = () => { if (mine) setMark((m) => ({ ...m, [key]: undefined })); setSkipMore((x) => ({ ...x, [key]: true })) }
    return (
      <Pressable key={key} onPress={off} accessibilityRole="button" accessibilityLabel={mine ? tr.unmark(label) : tr.skipAutoTag(label)} hitSlop={6} {...({ dataSet: mine ? { mark: key } : { autoadd: key } } as object)}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 4, height: 22, paddingHorizontal: 8, borderRadius: 11, opacity: pressed ? 0.45 : 1 },
          mine ? { borderWidth: 1, borderColor: alpha(th.ink, th.dark ? 0.4 : 0.3), paddingHorizontal: 7 } : { backgroundColor: alpha(th.ink, 0.07) }, NO_RING]}>
        {st ? <Phase r={4.5} f={STATUS_PHASE[st]} color={c?.moon ?? th.ink} ring={c?.moon} /> : <Icon name={mine && icon === "star" ? "starOn" : (icon as IconName)} size={11} sw={1.8} color={th.ink} />}
        <Text style={font(500, 12, { color: c?.word ?? th.ink })}>{label}</Text>
        <Icon name="close" size={10} color={th.sub} sw={2} />
      </Pressable>
    )
  }
  const bellChip = !editing && reminder?.label ? (
    <Pressable key="bell" onPress={reminder.clear} accessibilityRole="button" accessibilityLabel={tr.chats.remindOff} hitSlop={6} {...({ dataSet: { mark: "bell" } } as object)}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 4, height: 22, paddingHorizontal: 7, borderRadius: 11, borderWidth: 1, borderColor: alpha(th.ink, th.dark ? 0.4 : 0.3), opacity: pressed ? 0.45 : 1 }, NO_RING]}>
      <Icon name="bell" size={11} sw={1.8} color={th.ink} />
      <Text style={font(500, 12, { color: th.ink })}>{reminder.label}</Text>
      <Icon name="close" size={10} color={th.sub} sw={2} />
    </Pressable>
  ) : null
  const extraChips = [addStatus && (!look || !!mark.status) && more("status", tr.status[addStatus], addStatus, !!mark.status), addStar && (!look || !!mark.star) && more("star", tr.important, "star", !!mark.star), bellChip].filter(Boolean)
  /** picked with "/" and nothing from the filter: what happens on send, in words, after the chips */
  const markHint = picked && !autoShown && !look && (
    <Text key="mark-hint" numberOfLines={1} style={font(400, compact ? 11.5 : 12, { color: th.sub, flexShrink: 1, marginLeft: 2 })}>
      {tr.markedAs([mark.status && tr.status[mark.status], mark.star && tr.important].filter(Boolean).join(" · "), !!editing)}
    </Text>
  )
  const chips0 = (look ? [] : adds).map((t) => (
    <Pressable key={t} onPress={() => setSkip((x) => [...x, t])} accessibilityRole="button" accessibilityLabel={tr.skipAutoTag(t)} hitSlop={6}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
      <TagChip tag={t} on={th} size={13}>{(c) => <View style={{ marginLeft: 4, marginRight: -2 }}><Icon name="close" size={10} color={c} sw={2} /></View>}</TagChip>
    </Pressable>
  ))
  const chips = [...extraChips, ...chips0, markHint]
  // "/" on phones: the commands as small pills in the row above the text (Classic: glass ones, like its other pills)
  const pillCut = sepAfter(pills)
  const pill = (k: SlashItem, i: number) => {
    const lit = keys && i === on
    const inner = (
      <>
        <SlashIcon kind={k} color={th.ink} size={13} />
        <Text selectable={false} style={font(500, classic ? 12 : 13, { color: th.ink })}>{tr.slash[k]}</Text>
        <Text selectable={false} style={inter(400, 11.5, { color: th.sub })}>{SLASH_HINT[k]}</Text>
      </>
    )
    const sep = i === pillCut && <View key="sep" style={{ width: 1, height: 16, marginHorizontal: classic ? 1 : 2, backgroundColor: alpha(th.ink, th.dark ? 0.25 : 0.18) }} />
    return [
      <Pressable key={k} onPress={() => choose(k)} onLayout={(e) => { pillX.current[k] = e.nativeEvent.layout.x }} accessibilityRole="button" accessibilityLabel={tr.slash[k]} aria-selected={lit}
        hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }} {...KEEP_FOCUS} style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        {classic
          ? <Glass dark={th.dark} radius={14} style={[{ flexDirection: "row", alignItems: "center", gap: 6, height: 28, paddingHorizontal: 11 }, lit && { boxShadow: `0px 0px 0px 1px ${alpha(th.ink, 0.4)}` }]}>{inner}</Glass>
          : <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 24, borderRadius: 12, paddingHorizontal: 10, backgroundColor: lit ? alpha(th.ink, th.dark ? 0.3 : 0.17) : chipOn(undefined, th).fill }}>{inner}</View>}
      </Pressable>,
      sep,
    ]
  }
  // after the tag pills: how a new tag is made (words, not a button). Classic's row stands on the page, not on the pill.
  // Phones: it keeps the row's end while the pills scroll, or it would be out of sight behind them
  const quiet = classic ? page.sub : th.sub
  const hintOut = compact && sugg.length > 0
  const hint = !tagHint ? null : typing?.query ? (
    <View key="new-tag" style={{ height: classic ? 28 : 22, maxWidth: Math.round(winW * 0.55), borderRadius: 14, paddingHorizontal: classic ? 11 : 9, justifyContent: "center", borderWidth: 1, borderStyle: "dashed", borderColor: alpha(quiet, 0.45) }}>
      <Text numberOfLines={1} style={cjk(400, 12, { color: quiet })}>{tagHint}</Text>
    </View>
  ) : <Text key="new-tag" numberOfLines={1} style={font(400, 12.5, { color: quiet, marginLeft: sugg.length ? 2 : 0 })}>{tagHint}</Text>
  /** wide screens: the commands float just above the box, their left edge on the text's */
  const floating = (left: number, gap: number) => menu.length > 0 && (
    <View style={{ position: "absolute", bottom: "100%", left, width: SLASH_W, marginBottom: gap, zIndex: 10 }}>
      <Enter dy={4} duration={140}>
        <SlashList items={menu} active={on} onActive={(i) => setAct({ key: slashKey, i })} onPick={choose} maxH={Math.min(SLASH_MAX_H, Math.max(120, winH - 240))} />
      </Enter>
    </View>
  )
  /** a key in the field, before the field acts on it; true = dealt with here. `e` = what to stop (the web's own event) */
  const onKey = (ne: any, e: { preventDefault?: () => void; stopPropagation?: () => void } = ne): boolean => {
    // web with a real keyboard: Enter sends, Shift+Enter = new line. Never while an IME (pinyin…) is composing:
    // that Enter picks the candidate. Touch phones keep Enter = new line (no Shift key there).
    if (!isWeb || ne.isComposing || ne.keyCode === 229) return false
    const mod = (ne.metaKey || ne.ctrlKey) && !ne.altKey
    // a #tag being typed: Tab fills in the first one offered (the only one, when one matches) instead of leaving the box
    if (ne.key === "Tab" && !ne.shiftKey && !ne.altKey && !ne.metaKey && !ne.ctrlKey && typing && sugg.length > 0) {
      e.preventDefault?.(); e.stopPropagation?.(); pick(sugg[0]); return true
    }
    // "/done" and a space: Done is picked, the "/done" goes (the space never goes in)
    if (slash && shut !== slash.start && ne.key === " " && !mod && !ne.altKey) {
      const k = slashExact(slash.query, SLASH_NAMES)
      if (k) { e.preventDefault?.(); e.stopPropagation?.(); choose(k); return true }
    }
    // the "/" commands: Esc closes them (and nothing else); ↑ ↓ move, Enter or Tab picks instead of sending
    if (slash && cmds.length > 0 && (menu.length > 0 || pills.length > 0)) {
      const k = ne.key
      if (k === "Escape") { e.preventDefault?.(); e.stopPropagation?.(); setShut(slash.start); return true }
      if (keys) {
        const step = ne.altKey || mod || ne.shiftKey ? 0 : k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0
        if (step) { e.preventDefault?.(); setAct({ key: slashKey, i: (on + step + cmds.length) % cmds.length }); return true }
        if ((k === "Enter" || k === "Tab") && !ne.shiftKey) { e.preventDefault?.(); choose(cmds[on]); return true }
      }
    }
    const f = (MAC ? ne.metaKey : ne.ctrlKey) && !ne.altKey && !ne.shiftKey ? ({ b: "bold", i: "italic", k: "link" } as const)[String(ne.key).toLowerCase() as "b"] : undefined
    if (f) { e.preventDefault?.(); format(f); return true }
    if (ne.key !== "Enter") return false
    if (ne.shiftKey || (!KEYBOARD_ENTER_SENDS && !mod)) {
      if (rich) return false // the rich box makes its own new line (the next list item…)
      // a new line: in a list, the next item (done here rather than in onText so undo works)
      const { text, start, end } = now()
      const edit = newLine(text, start, end)
      if (edit) { e.preventDefault?.(); apply(text, edit) }
      return !!edit
    }
    e.preventDefault?.()
    if (canSend) send()
    return true
  }
  const plainField = (
    <TextInput {...KEYBOARD}
      ref={input}
      value={value}
      onChangeText={onText}
      onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
      placeholder={tr.writePlaceholder}
      placeholderTextColor={classic && !th.dark && !classic.fill ? "#5D6575" : th.sub}
      selectionColor={isWeb ? undefined : CARET}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      multiline
      onKeyPress={(e: any) => { onKey(e.nativeEvent, e) }}
      style={[cjk(classic ? 300 : 400, 15, { color: th.ink, lineHeight: 22 }), { flex: 1, ...(Platform.OS === "web" ? { height: h } : NATIVE_H), marginBottom: look ? 0 : !classic ? 7 : compact ? 8 : 11, paddingTop: 0, paddingBottom: 0, paddingHorizontal: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]}
      accessibilityLabel={tr.write}
    />
  )
  const field = rich && Rich ? (
    <Rich
      ref={box}
      value={value}
      onChange={onChange}
      placeholder={tr.writePlaceholder}
      placeholderColor={classic && !th.dark && !classic.fill ? "#5D6575" : th.sub}
      label={tr.write}
      maxHeight={maxH}
      marginBottom={look ? 0 : !classic ? 7 : compact ? 8 : 11}
      tone={th}
      classic={classic}
      weight={classic ? 300 : 400}
      chips={chipCss}
      focusNow={focused}
      onKey={onKey}
      onCaret={setRc}
      onComposing={setComposing}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    />
  ) : plainField
  if (look) return lookBox()
  // Classic: the big white pill with a round dark button, "Aa" always beside it; suggestions, the format buttons and
  // "Editing" are small glass pills above it
  if (classic) {
    const r = compact ? 19 : 22, mini = { radius: 14, style: { height: 28, alignItems: "center", justifyContent: "center" } } as const
    return (
      <View {...COMPOSER} style={{ paddingHorizontal: compact ? 14 : 18, paddingTop: compact ? 6 : 8, paddingBottom: compact ? bottom + 8 : Math.max(bottom, 10) + 16 }}>
        {extras}
        {floating(18 + 22, 0)}
        {(editing || formats || sugg.length > 0 || pills.length > 0 || !!tagHint) && (
          <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(100)} style={{ flexDirection: "row", alignItems: "center", marginBottom: 8, gap: 6 }}>
            {editing && (
              <Glass dark={classic.smoke.dark} radius={14} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 12, height: 28 }}>
                <Text style={font(500, 11.5, { color: classic.smoke.ink })}>{tr.editing}</Text>
                <Pressable onPress={onCancelEdit} accessibilityRole="button" accessibilityLabel={tr.cancelEdit} hitSlop={8} style={[{ width: 30, height: 28, alignItems: "center", justifyContent: "center" }, NO_RING]}><Icon name="close" size={12} color={classic.smoke.ink} /></Pressable>
              </Glass>
            )}
            {/* room for the pills' shadow: a scroll area cuts it off */}
            <ScrollView ref={rowScroll} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={[{ marginVertical: -8 }, hintOut && !!hint && { flex: 1 }]} contentContainerStyle={{ gap: 6, alignItems: "center", paddingRight: 8, paddingVertical: 8 }}>
              {fmt && FORMATS.map(([f, icon]) => (
                <Pressable key={f} onPress={() => format(f)} accessibilityRole="button" accessibilityLabel={tr.format[f]} hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }} {...KEEP_FOCUS} style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  <Glass dark={th.dark} radius={14} style={[mini.style, { width: 38 }]}>{icon ? <Icon name={icon} size={15} color={th.ink} /> : letter(f, 14)}</Glass>
                </Pressable>
              ))}
              {sugg.map((t, i) => (
                <Enter key={t} scale={0.9} duration={160}>
                  <Pressable onPress={() => pick(t)} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8 }} {...KEEP_FOCUS} style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                    <Glass dark={th.dark} radius={14} style={[mini.style, { paddingHorizontal: 11, flexDirection: "row" }]}><Text style={cjk(500, 12, { color: th.ink })}>#{t}</Text>{i === 0 && tabKey}</Glass>
                  </Pressable>
                </Enter>
              ))}
              {pills.map(pill)}
              {!hintOut && hint}
            </ScrollView>
            {hintOut && !!hint && <View style={{ flexShrink: 0 }}>{hint}</View>}
          </Animated.View>
        )}
        <Glass dark={th.dark} radius={compact ? 24 : 29} style={{ minHeight: compact ? 48 : 58, paddingLeft: compact ? 18 : 22, paddingRight: compact ? 5 : 7, paddingVertical: compact ? 5 : 7 }}>
          {anyAdds && (
            <Enter duration={160} layer={false} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingTop: compact ? 5 : 6, paddingBottom: 2 }}>
              {autoShown && <Text style={font(400, 11.5, { color: th.sub, marginRight: 2 })}>{tr.adds}</Text>}
              {chips}
            </Enter>
          )}
          {!!waitRow && <View style={{ paddingTop: compact ? 7 : 8, marginLeft: compact ? -6 : -8 }}>{waitRow}</View>}
          <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
            {clip(2 * r, compact ? 9 : 12, compact ? 13 : 15)}
            {field}
            {undo}
            {!(oneOf && undo) && <Pressable onPress={toggleFormats} accessibilityRole="button" accessibilityLabel={tr.format.toggle} accessibilityState={{ expanded: formats }} hitSlop={{ top: 4, bottom: 4, left: 8, right: 4 }} {...KEEP_FOCUS}
              style={({ pressed }) => [{ width: 24, height: 2 * r, marginLeft: compact ? 2 : 6, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.4 : 1 }, NO_RING]}>
              <Text selectable={false} style={inter(formats ? 600 : 400, 13.5, { color: formats ? th.ink : th.sub })}>Aa</Text>
            </Pressable>}
            <Pressable onPress={() => canSend && send()} accessibilityRole="button" accessibilityLabel={sendLabel} aria-busy={uploading || undefined} hitSlop={6}
              style={({ pressed }) => [{ width: 2 * r, height: 2 * r, borderRadius: r, backgroundColor: th.ink, alignItems: "center", justifyContent: "center", marginLeft: compact ? 2 : 6, opacity: canSend ? 1 : 0.85, transform: [{ scale: pressed ? 0.9 : 1 }] }, NO_RING]}>
              {sendIcon(15, th.bg, 1.9)}
            </Pressable>
          </View>
        </Glass>
      </View>
    )
  }
  const padTop = short ? 10 : 13
  const body = (
    <>
      {rowView()}
      {chipsView()}
      {waitRow}
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        {clip(36, narrow ? 8 : 10, glass ? 10 : 0)}
        {field}
        {undo}
        {/* quiet "Aa" beside the send button while writing; when the format row is open it sits at that row's end */}
        {writing && !(row && fmt) && !(oneOf && undo) && <View style={{ height: 36, justifyContent: "center", marginLeft: narrow ? 9 : 12 }}>{aa}</View>}
        <Pressable onPress={() => canSend && send()} accessibilityRole="button" accessibilityLabel={sendLabel} aria-busy={uploading || undefined} hitSlop={6}
          style={({ pressed }) => [{ width: 36, height: 36, borderRadius: 18, backgroundColor: th.inverse.bg, alignItems: "center", justifyContent: "center", marginLeft: narrow ? 10 : 14, transform: [{ scale: pressed ? 0.9 : 1 }] }, NO_RING]}>
          {sendIcon(16, th.inverse.ink, 2.1)}
        </Pressable>
      </View>
    </>
  )
  if (glass) return (
    <View {...COMPOSER} style={{ paddingHorizontal: EDGE - 12, paddingTop: 6, paddingBottom: bottom + (compact ? 8 : 18) }}>
      {extras}
      {floating(EDGE - 12 + 18, 2)}
      <Glass dark={th.dark} radius={26} style={{ paddingTop: 8, paddingBottom: 8, paddingLeft: 18, paddingRight: 8 }}>{body}</Glass>
    </View>
  )
  return (
    <View {...COMPOSER} style={{ paddingHorizontal: EDGE }}>
      {extras}
      <View style={{ borderTopWidth: 1, borderTopColor: th.hair, paddingTop: padTop, paddingBottom: Math.max(bottom, 0) + (compact ? (short ? 10 : bottom ? 6 : 16) : 20) }}>
        {floating(0, 8)}
        {body}
      </View>
    </View>
  )

  /** above the words while they are there: "Editing", the tags offered, the formats, the "/" pills */
  function rowView() {
    return row && (
        <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(100)} style={{ flexDirection: "row", alignItems: "center", minHeight: 24, marginBottom: 9, gap: 14 }}>
          {editing && (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={font(600, 13, { color: th.ink })}>{tr.editing}</Text>
              <Pressable onPress={onCancelEdit} accessibilityRole="button" accessibilityLabel={tr.cancelEdit} hitSlop={10} style={[{ marginLeft: 5 }, NO_RING]}>
                <Icon name="close" size={14} color={th.sub} />
              </Pressable>
            </View>
          )}
          <ScrollView ref={rowScroll} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={{ flex: 1 }} contentContainerStyle={{ gap: !fmt ? 8 : compact ? 14 : 12, alignItems: "center", paddingRight: 8 }}>
            {fmt && FORMATS.map(([f, icon], i) => (
              <Pressable key={f} onPress={() => format(f)} accessibilityRole="button" accessibilityLabel={tr.format[f]} hitSlop={{ top: 8, bottom: 8, left: 5, right: 5 }} {...KEEP_FOCUS}
                style={({ pressed }) => [{ minWidth: i ? 28 : 18, height: 24, alignItems: i ? "center" : "flex-start", justifyContent: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
                {icon ? <Icon name={icon} size={17} /> : letter(f)}
              </Pressable>
            ))}
            {sugg.map((t, i) => (
              <Enter key={t} dy={4} duration={160} layer={false}>
                <Pressable onPress={() => pick(t)} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} {...KEEP_FOCUS} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
                  <TagChip tag={t} on={th} size={14} />{i === 0 && tabKey}
                </Pressable>
              </Enter>
            ))}
            {pills.map(pill)}
            {!hintOut && hint}
          </ScrollView>
          {hintOut && !!hint && <View style={{ flexShrink: 0 }}>{hint}</View>}
          {fmt && aa}
        </Animated.View>
      )
  }
  /** what this note gets, each with its × */
  function chipsView() {
    return anyAdds && (
      <Enter duration={160} layer={false} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 6, paddingBottom: 7 }}>
          {autoShown && <Text style={font(400, 13, { color: th.sub })}>{tr.adds}</Text>}
          {chips}
        </Enter>
      )
  }
  /** a chat's writing box (EV0-142), in every theme: the same field, rows and buttons, another frame */
  function lookBox() {
    const wide = look === "wide", solid = page.bgMode === "photo"
    const soft = { backgroundColor: solid ? page.soft : alpha(page.ink, page.dark ? 0.1 : 0.07) }
    const out = solid ? page.softTone : page // what stands beside the box is on the page
    const sendBtn = (
      <Pressable onPress={() => canSend && send()} accessibilityRole="button" accessibilityLabel={sendLabel} aria-busy={uploading || undefined} hitSlop={6}
        style={({ pressed }) => [{ width: 38, height: 38, borderRadius: 19, backgroundColor: page.inverse.bg, alignItems: "center", justifyContent: "center", transform: [{ scale: pressed ? 0.9 : 1 }] }, NO_RING]}>
        {sendIcon(18, page.inverse.ink, 2)}
      </Pressable>
    )
    const tool = (key: string, icon: IconName, label: string, on: boolean, press: () => void) => (
      <Pressable key={key} {...tip(label)} {...KEEP_FOCUS} {...({ dataSet: { tool: key } } as object)} onPress={press} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} hitSlop={4}
        style={({ pressed }) => [{ width: 32, height: 32, marginRight: 8, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: on ? alpha(th.ink, th.dark ? 0.16 : 0.09) : undefined, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name={icon} size={20} sw={1.6} color={on ? th.ink : th.sub} />
      </Pressable>
    )
    const hash = () => {
      if (rich) { box.current?.focus(); return box.current?.replaceAround(0, 0, rc.before && !/\s$/.test(rc.before) ? " #" : "#") }
      const { text, start, end } = now(), insert = start > 0 && !/\s/.test(text[start - 1]) ? " #" : "#", c = start + insert.length
      apply(text, { from: start, to: end, insert, start: c, end: c })
      if (!isWeb) input.current?.focus()
    }
    const todo = () => { if (mark.status === "todo") setMark((m) => ({ ...m, status: undefined })); else if (!mark.status && addStatus === "todo") setSkipMore((x) => ({ ...x, status: true })); else pickMark("todo") }
    // the words are on one line beside "Aa" (phones: only while writing)
    const words = (
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        {field}
        {!wide && writing && !(row && fmt) && <View style={{ height: 22, justifyContent: "center", marginLeft: 12 }}>{aa}</View>}
      </View>
    )
    const inside = <>{rowView()}{chipsView()}{!!waitRow && <View style={{ marginLeft: -6 }}>{waitRow}</View>}{words}</>
    const tone = classic ? classic.panel : solid && !glass ? page.softTone : null
    const frame = (style: ViewStyle & { borderRadius: number }, children: ReactNode) => {
      const body = tone ? <OnTone tone={tone}>{children}</OnTone> : children
      return glass ? <Glass dark={th.dark} radius={style.borderRadius} style={style}>{body}</Glass> : <View style={[style, soft]}>{body}</View>
    }
    const side = pad ?? 14
    return (
      <View {...COMPOSER} {...({ dataSet: { composer: "1", look } } as object)} style={wide ? { paddingHorizontal: side, paddingTop: 14, paddingBottom: Math.max(bottom, 20) } : { paddingHorizontal: side, paddingTop: 10, paddingBottom: compact ? bottom + 10 : Math.max(bottom, 20) }}>
        {extras}
        {floating(wide ? side + 18 : side + 48 + 15, 2)}
        {wide ? frame({ borderRadius: 22, paddingTop: 14, paddingRight: 12, paddingBottom: 10, paddingLeft: 18 }, (
          <>
            {inside}
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12, marginLeft: -6 }}>
              {canAttach && <View {...({ dataSet: { attach: "1" } } as object)}>{tool("clip", "clip", tr.files.attach, false, openAttach)}</View>}
              {tool("tag", "hash", tr.chats.tool.tag, false, hash)}
              {tool("todo", "todo", tr.chats.tool.todo, addStatus === "todo", todo)}
              {!editing && reminder && tool("bell", "bell", tr.chats.tool.remind, !!reminder.label, reminder.open)}
              {writing && !(row && fmt) && <View style={{ marginLeft: 4 }}>{aa}</View>}
              <View style={{ flex: 1 }} />
              {sendBtn}
            </View>
          </>
        )) : (
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
            {canAttach && (
              <Pressable onPress={openAttach} accessibilityRole="button" accessibilityLabel={tr.files.attach} aria-haspopup={compact ? "dialog" : undefined} hitSlop={4} {...KEEP_FOCUS} {...({ dataSet: { attach: "1" } } as object)}
                style={({ pressed }) => [{ width: 38, height: 38, borderRadius: 19, marginBottom: 2, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, soft, NO_RING]}>
                <Icon name="clip" size={18} sw={1.7} color={out.ink} />
              </Pressable>
            )}
            {frame({ flex: 1, minWidth: 0, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 15 }, inside)}
            <View style={{ marginBottom: 2 }}>{sendBtn}</View>
          </View>
        )}
      </View>
    )
  }
}
