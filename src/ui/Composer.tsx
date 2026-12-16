import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Enter } from "./Enter"
import { Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputInstance } from "react-native"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { addLink, applyEdit, newLine, newLineTyped, pasteBlocks, pasteUrl, toggleList, toggleMark, type Edit } from "../lib/compose"
import { htmlToMd } from "../lib/htmlToMd"
import { tagAtCursor } from "../lib/notes"
import { prefs } from "../lib/prefs"
import { inFence } from "../lib/rich"
import { usePhone } from "./compact"
import { Glass } from "./Glass"
import { Icon, type IconName } from "./Icon"
import { chipColors, useTagColor } from "./tagColor"
import { C, cjk, inter } from "./theme"

// a fine pointer (mouse/trackpad) = desktop browser with a keyboard
const KEYBOARD_ENTER_SENDS = Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches

// iOS/Android: a multiline input sizes itself to its text between these bounds (grows and shrinks back). Driving
// height from onContentSizeChange never shrank: the reported content size stays at the input's current height.
const NATIVE_H = { minHeight: 22, maxHeight: 132 }

type Format = "bold" | "italic" | "bullet" | "number" | "check" | "link"
const FORMATS: [Format, IconName][] = [["bold", "bold"], ["italic", "italic"], ["bullet", "list"], ["number", "numbers"], ["check", "checklist"], ["link", "link"]]
const formatEdit = (f: Format, t: string, a: number, b: number): Edit =>
  f === "bold" ? toggleMark(t, a, b, "**") : f === "italic" ? toggleMark(t, a, b, "*") : f === "link" ? addLink(t, a, b) : toggleList(t, a, b, f)

const isWeb = Platform.OS === "web"
// Macs: only Cmd (there Ctrl+B / Ctrl+K move the cursor / delete to the end of the line); elsewhere Ctrl
const MAC = isWeb && typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform)
// web: a mouse down / tap on a format button must not take the focus (and the selection) away from the text
const KEEP_FOCUS = isWeb ? ({ onMouseDown: (e: any) => e.preventDefault(), tabIndex: -1 } as object) : null
const NO_RING = isWeb ? ({ outlineStyle: "none" } as object) : null

/** the glass pill at the bottom: "Write a thought…", #tag suggestions or (behind "Aa") the format buttons above it, round
 *  dark send button. The text is the note's Markdown as it is stored. */
export function Composer({ value, onChange, onSend, tags, editing, onCancelEdit, autoTags = [] }: {
  value: string
  onChange: (s: string) => void
  /** extra: the filter's tags to append to this new note (minus the ones × removed for this message) */
  onSend: (extra: string[]) => void
  tags: string[]
  /** while a tag filter is on: these tags are added to every new note ("adds Orbit × 灵感 ×") */
  autoTags?: string[]
  editing?: boolean
  onCancelEdit?: () => void
}) {
  const bottom = useSafeAreaInsets().bottom
  const compact = usePhone() // small phones: 48 tall pill, 38 send button, sits closer to the bottom
  const { t: tr, font } = useT()
  const [sel, setSel] = useState({ start: value.length, end: value.length })
  const [h, setH] = useState(22)
  const maxH = compact ? 132 : 260 // long notes get more room on a wide screen
  const [formats, setFormats] = useState(false)
  useEffect(() => { prefs.get("formatRow").then((v) => setFormats(v === "1")) }, [])
  const input = useRef<TextInputInstance>(null)
  const color = useTagColor()
  // auto tags left off the current message; they come back after sending or when the filter changes
  const [skip, setSkip] = useState<string[]>([])
  const autoKey = autoTags.join("\n")
  useEffect(() => setSkip([]), [autoKey])
  const adds = editing ? [] : autoTags.filter((t) => !skip.includes(t))
  const send = () => { onSend(adds); setSkip([]) }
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
  const typing = tagAtCursor(value, cursor)
  const q = typing?.query.toLowerCase() ?? ""
  const sugg = typing ? tags.filter((t) => t.toLowerCase().startsWith(q) && t.toLowerCase() !== q).slice(0, 6) : []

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
      try {
        if (e.insert.length < 20000) document.execCommand(e.insert ? "insertText" : "delete", false, e.insert)
        if (el.value !== next) {
          el.setSelectionRange(0, 0)
          el.setRangeText(next, 0, el.value.length, "end")
          el.dispatchEvent(new Event("input", { bubbles: true }))
        }
      } finally { applying.current = false }
      pending.current = p
      select(p)
      return
    }
    pending.current = p
    onChange(next)
  }
  const onText = (next: string) => {
    // phones (and keyboards without a usable Enter key event): a new line typed in a list continues it
    const e = applying.current ? null : newLineTyped(value, next, sel)
    if (!e) return onChange(next)
    pending.current = { start: e.start, end: e.end }
    onChange(applyEdit(value, e))
  }
  const format = (f: Format) => {
    const { text, start, end } = now()
    apply(text, formatEdit(f, text, start, end))
    if (!isWeb) input.current?.focus()
  }
  const toggleFormats = () => { setFormats(!formats); prefs.set("formatRow", formats ? null : "1") }

  // web paste: a URL over selected words = a link; rich text with real structure = this Markdown; else the plain text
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
    if (!e) return
    ev.preventDefault()
    apply(text, e)
  }
  useEffect(() => {
    const el = area()
    if (!el?.addEventListener) return
    const f = (e: Event) => onPaste.current(e as ClipboardEvent)
    el.addEventListener("paste", f)
    return () => el.removeEventListener("paste", f)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (t: string) => {
    if (!typing) return
    const rest = value.slice(cursor).match(/^[^\s]*[ \t]*/)![0].length // the rest of the word being typed
    const c = typing.start + t.length + 2
    apply(value, { from: typing.start, to: cursor + rest, insert: `#${t} `, start: c, end: c })
    input.current?.focus()
  }
  const canSend = value.trim().length > 0

  return (
    <View style={{ paddingHorizontal: compact ? 14 : 18, paddingBottom: compact ? bottom + 8 : Math.max(bottom, 10) + 16, paddingTop: compact ? 6 : 8 }}>
      {(editing || formats || sugg.length > 0) && (
        <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(100)} style={{ flexDirection: "row", alignItems: "center", marginBottom: 8, gap: 6 }}>
          {editing && (
            <Glass dark radius={14} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingRight: 4, height: 28 }}>
              <Text style={font(500, 11.5, { color: "#fff" })}>{tr.editing}</Text>
              <Pressable onPress={onCancelEdit} accessibilityLabel={tr.cancelEdit} hitSlop={8} style={{ marginLeft: 6, padding: 4 }}>
                <Icon name="close" size={11} color="#fff" />
              </Pressable>
            </Glass>
          )}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
            {formats && sugg.length === 0 && FORMATS.map(([f, icon]) => (
              <Pressable key={f} onPress={() => format(f)} accessibilityRole="button" accessibilityLabel={tr.format[f]} hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }} {...KEEP_FOCUS}
                style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Glass radius={14} style={{ width: 38, height: 28, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={icon} size={15} color={C.text} sw={1.3} />
                </Glass>
              </Pressable>
            ))}
            {sugg.map((t) => (
              <Enter key={t} scale={0.9} duration={160}>
                <Pressable onPress={() => pick(t)} {...KEEP_FOCUS}>
                  <Glass radius={14} style={{ height: 28, paddingHorizontal: 11, justifyContent: "center" }}>
                    <Text style={cjk(500, 12, { color: C.text })}>#{t}</Text>
                  </Glass>
                </Pressable>
              </Enter>
            ))}
          </ScrollView>
        </Animated.View>
      )}
      <Glass radius={compact ? 24 : 29} style={{ minHeight: compact ? 48 : 58, paddingLeft: compact ? 18 : 22, paddingRight: compact ? 5 : 7, paddingVertical: compact ? 5 : 7 }}>
        {adds.length > 0 && (
          <Enter duration={160} layer={false} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingTop: compact ? 5 : 6, paddingBottom: 2 }}>
            <Text style={font(400, 11.5, { color: C.sub, marginRight: 2 })}>{tr.adds}</Text>
            {adds.map((t) => {
              const c = chipColors(color(t), "light")
              return (
                <Pressable key={t} onPress={() => setSkip((x) => [...x, t])} accessibilityLabel={tr.skipAutoTag(t)}
                  style={[{ flexDirection: "row", alignItems: "center", height: 24, paddingLeft: 9, paddingRight: 7, borderRadius: 12, backgroundColor: c.bg, ...(c.shadow ? { boxShadow: c.shadow } : {}) }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}>
                  <Text style={cjk(500, 12, { color: c.fg })}>{t}</Text>
                  <View style={{ marginLeft: 4 }}><Icon name="close" size={9} color={c.fg} sw={1.8} /></View>
                </Pressable>
              )
            })}
          </Enter>
        )}
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        <TextInput
          ref={input}
          value={value}
          onChangeText={onText}
          onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
          placeholder={tr.writePlaceholder}
          placeholderTextColor={C.faint}
          multiline
          onKeyPress={(e: any) => {
            // web with a real keyboard: Enter sends, Shift+Enter = new line. Never while an IME (pinyin…) is composing:
            // that Enter picks the candidate. Touch phones keep Enter = new line (no Shift key there).
            const ne = e.nativeEvent
            if (!isWeb || ne.isComposing || ne.keyCode === 229) return
            const mod = (ne.metaKey || ne.ctrlKey) && !ne.altKey
            const f = (MAC ? ne.metaKey : ne.ctrlKey) && !ne.altKey && !ne.shiftKey ? ({ b: "bold", i: "italic", k: "link" } as const)[String(ne.key).toLowerCase() as "b"] : undefined
            if (f) { e.preventDefault?.(); return format(f) }
            if (ne.key !== "Enter") return
            if (ne.shiftKey || (!KEYBOARD_ENTER_SENDS && !mod)) {
              // a new line: in a list, the next item (done here rather than in onText so undo works)
              const { text, start, end } = now()
              const edit = newLine(text, start, end)
              if (edit) { e.preventDefault?.(); apply(text, edit) }
              return
            }
            e.preventDefault?.()
            if (canSend) send()
          }}
          style={[cjk(300, 15, { color: C.text, lineHeight: 22 }), { flex: 1, ...(Platform.OS === "web" ? { height: h } : NATIVE_H), marginBottom: compact ? 8 : 11, paddingTop: 0, paddingBottom: 0, outlineStyle: "none" } as any]}
          accessibilityLabel={tr.write}
        />
        {/* quiet "Aa": shows / hides the format buttons. Narrow (it takes 20px from the text), with a taller, wider tap area */}
        <Pressable onPress={toggleFormats} accessibilityRole="button" accessibilityLabel={tr.format.toggle} accessibilityState={{ expanded: formats }} hitSlop={{ top: 4, bottom: 4, left: 8, right: 4 }} {...KEEP_FOCUS}
          style={({ pressed }) => [{ width: 24, height: compact ? 38 : 44, marginLeft: compact ? 2 : 6, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.4 : 1 }, NO_RING]}>
          <Text selectable={false} style={inter(formats ? 600 : 400, 13.5, { color: formats ? C.text : C.faint })}>Aa</Text>
        </Pressable>
        <Pressable onPress={() => canSend && send()} accessibilityLabel={editing ? tr.save : tr.send} hitSlop={6}
          style={({ pressed }) => ({ width: compact ? 38 : 44, height: compact ? 38 : 44, borderRadius: compact ? 19 : 22, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", marginLeft: compact ? 2 : 6, opacity: canSend ? 1 : 0.85, transform: [{ scale: pressed ? 0.9 : 1 }] })}>
          <Icon name={editing ? "check" : "up"} size={15} color="#fff" sw={1.7} />
        </Pressable>
        </View>
      </Glass>
    </View>
  )
}
