import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Enter } from "./Enter"
import { Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputInstance } from "react-native"
import Animated, { FadeIn, FadeOut } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { tagAtCursor } from "../lib/notes"
import { usePhone } from "./compact"
import { Glass } from "./Glass"
import { Icon } from "./Icon"
import { chipColors, useTagColor } from "./tagColor"
import { C, cjk, inter } from "./theme"

// a fine pointer (mouse/trackpad) = desktop browser with a keyboard
const KEYBOARD_ENTER_SENDS = Platform.OS === "web" && typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches

// iOS/Android: a multiline input sizes itself to its text between these bounds (grows and shrinks back). Driving
// height from onContentSizeChange never shrank: the reported content size stays at the input's current height.
const NATIVE_H = { minHeight: 22, maxHeight: 132 }

/** the glass pill at the bottom: "Write a thought…", #tag suggestions, round dark send button */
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
    setH(Math.min(132, Math.max(22, sh)))
  }, [value])
  // the selection event can lag one keystroke behind the text: typing at the end counts as the end
  const cursor = sel.start >= value.length - 1 ? value.length : sel.start
  const typing = tagAtCursor(value, cursor)
  const q = typing?.query.toLowerCase() ?? ""
  const sugg = typing ? tags.filter((t) => t.toLowerCase().startsWith(q) && t.toLowerCase() !== q).slice(0, 6) : []

  const pick = (t: string) => {
    if (!typing) return
    const before = value.slice(0, typing.start)
    const after = value.slice(cursor).replace(/^[^\s]*/, "")
    const next = `${before}#${t} ${after.trimStart()}`
    onChange(next)
    const c = before.length + t.length + 2
    setSel({ start: c, end: c })
    input.current?.focus()
  }
  const canSend = value.trim().length > 0

  return (
    <View style={{ paddingHorizontal: compact ? 14 : 18, paddingBottom: compact ? bottom + 8 : Math.max(bottom, 10) + 16, paddingTop: compact ? 6 : 8 }}>
      {(editing || sugg.length > 0) && (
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
            {sugg.map((t) => (
              <Enter key={t} scale={0.9} duration={160}>
                <Pressable onPress={() => pick(t)}>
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
          onChangeText={onChange}
          onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
          placeholder={tr.writePlaceholder}
          placeholderTextColor={C.faint}
          multiline
          onKeyPress={(e: any) => {
            // web with a real keyboard: Enter sends, Shift+Enter = new line. Never while an IME (pinyin…) is composing:
            // that Enter picks the candidate. Touch phones keep Enter = new line (no Shift key there).
            if (Platform.OS !== "web" || e.nativeEvent.key !== "Enter") return
            const ne = e.nativeEvent
            if (ne.isComposing || ne.keyCode === 229 || ne.shiftKey || e.shiftKey) return
            if (!KEYBOARD_ENTER_SENDS && !(ne.metaKey || ne.ctrlKey || e.metaKey || e.ctrlKey)) return
            e.preventDefault?.()
            if (canSend) send()
          }}
          style={[cjk(300, 15, { color: C.text, lineHeight: 22 }), { flex: 1, ...(Platform.OS === "web" ? { height: h } : NATIVE_H), marginBottom: compact ? 8 : 11, paddingTop: 0, paddingBottom: 0, outlineStyle: "none" } as any]}
          accessibilityLabel={tr.write}
        />
        <Pressable onPress={() => canSend && send()} accessibilityLabel={editing ? tr.save : tr.send} hitSlop={6}
          style={({ pressed }) => ({ width: compact ? 38 : 44, height: compact ? 38 : 44, borderRadius: compact ? 19 : 22, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", marginLeft: 8, opacity: canSend ? 1 : 0.85, transform: [{ scale: pressed ? 0.9 : 1 }] })}>
          <Icon name={editing ? "check" : "up"} size={15} color="#fff" sw={1.7} />
        </Pressable>
        </View>
      </Glass>
    </View>
  )
}
