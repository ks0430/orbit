/** search over the notes, on the whole page (or a pane of the Chats look): the words on a line, then what was found */
import { useEffect, useState, type ReactNode } from "react"
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { excerpt, highlight } from "../lib/highlight"
import { dates } from "../lib/i18n"
import { KEYBOARD } from "../lib/keyboard"
import { useT } from "../lib/lang"
import { shownAt, type Note } from "../lib/notes"
import { plain } from "../lib/rich"
import { CARET, type Tone } from "../lib/themes"
import { Backdrop } from "./Backdrop"
import { useDims } from "./compact"
import { Panel } from "./Glass"
import { Icon } from "./Icon"
import { useOnBox, useTheme } from "./ThemeProvider"
import { cjk, EDGE, NO_RING, small } from "./theme"

/** the search words' line; Classic: a glass field */
function Field({ children }: { children: ReactNode }) {
  const th = useTheme()
  if (th.classic) return <Panel radius={24} style={{ height: 48, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 }}>{children}</Panel>
  return <View style={{ height: 46, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1.5, borderBottomColor: th.ink }}>{children}</View>
}

/** search takes the whole page: the words on a line at the top, then the results with only the match in ink */
export function SearchPanel({ q, setQ, results, onPick, onClose, textW, within, placeholder, children, above, plain: bare, pad }: { q: string; setQ: (s: string) => void; results: Note[]; onPick: (n: Note) => void; onClose: () => void; textW?: number; /** the filter narrows the search too: "in Trading" */ within?: string
  placeholder?: string; /** in place of the list of notes (the Files tab: its tiles) */ children?: ReactNode; /** stands before the results (the Chats look: the chats found) */ above?: ReactNode; /** inside a pane: no element behind, no room for the phone's status bar */ plain?: boolean; /** the margin at each side */ pad?: number }) {
  const { t, lang } = useT()
  const th = useTheme()
  const { phone, aside } = useDims()
  const inset = useSafeAreaInsets().top, top = bare && !phone ? 0 : inset
  const [area, setArea] = useState(0)
  const [used, setUsed] = useState(0)
  const on = q.trim() !== ""
  const cl = th.classic, side = pad ?? (cl ? (phone ? 12 : 18) : EDGE), field = useOnBox() // Classic: the words are typed on a box
  const hit = (n: Note, on: Tone, line?: boolean) => (
    <Pressable key={n.id} onPress={() => onPick(n)} accessibilityRole="button" style={({ pressed }) => [{ paddingVertical: 12, opacity: pressed ? 0.5 : 1 }, line && { borderTopWidth: 1, borderTopColor: on.hair }, NO_RING]}>
      <Text style={[small(on.sub), lang === "zh" && cjk(400, 12)]}>{dates.dayTime(lang, shownAt(n))}</Text>
      <Text numberOfLines={2} style={cjk(400, 15.5, { color: on.sub, marginTop: 5, lineHeight: 23.25 })}>
        {highlight(excerpt(plain(n.body), q), q).map((x, i) => (x.hit ? <Text key={i} style={cjk(600, 15.5, { color: on.ink })}>{x.text}</Text> : x.text))}
      </Text>
      {!!n.files?.length && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 5 }}>
          <Icon name="clip" size={13} sw={1.6} color={on.sub} />
          <Text numberOfLines={1} style={cjk(400, 13, { color: on.sub, flexShrink: 1 })}>
            {highlight(n.files.map((f) => f.name).join(" · "), q).map((x, i) => (x.hit ? <Text key={i} style={cjk(600, 13, { color: on.ink })}>{x.text}</Text> : x.text))}
          </Text>
        </View>
      )}
    </Pressable>
  )
  useEffect(() => {
    if (Platform.OS !== "web") return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.isComposing && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <View style={{ paddingTop: top + (cl ? (phone ? 8 : 17) : phone ? 4 : 16), paddingHorizontal: side }}>
        <Field>
          <Icon name="search" />
          <TextInput {...KEYBOARD} autoFocus value={q} onChangeText={setQ} placeholder={placeholder ?? t.searchPlaceholder} placeholderTextColor={field.sub} selectionColor={Platform.OS === "web" ? undefined : CARET} returnKeyType="search" autoCorrect={false}
            style={[cjk(400, 18, { color: field.ink }), { flex: 1, minWidth: 0, height: 44, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t.closeSearch} hitSlop={8} style={({ pressed }) => [{ width: 36, height: 44, marginRight: -9, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Icon name="close" size={17} color={field.sub} />
          </Pressable>
        </Field>
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setArea(e.nativeEvent.layout.height)}>
        {/* on phones only while the results leave room for it: grey words on a black planet would not read */}
        {children || bare ? null : phone ? <Backdrop place="corner" shown={area > 300 && used < area - 170} /> : aside && <Backdrop place="aside" />}
        <ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: side, paddingBottom: 30 }}>
          {children ? <View style={{ paddingTop: cl ? 14 : 20 }}>{children}</View> : <View onLayout={(e) => setUsed(e.nativeEvent.layout.height)} style={[{ paddingTop: cl ? 14 : 30 }, textW && !cl ? { maxWidth: textW } : null]}>
            {above}
            {on && <Text style={small(th.sub, { marginBottom: 12 })}>{results.length ? t.nNotes(results.length) : t.nothingFound}{within ? ` · ${within}` : ""}</Text>}
            {cl && on && results.length > 0 && (
              <Panel radius={26} style={{ paddingHorizontal: 20, paddingVertical: 6 }}>{results.map((n, i) => hit(n, cl.panel, i > 0))}</Panel>
            )}
            {!cl && on && results.map((n) => hit(n, th))}
          </View>}
        </ScrollView>
      </View>
    </>
  )
}

/** the notes whose words or file names have `q` in them (lower case, trimmed), the newest first */
export const searchNotes = (notes: readonly Note[], q: string, max = 60): Note[] =>
  q ? notes.filter((n) => n.body.toLowerCase().includes(q) || plain(n.body).toLowerCase().includes(q) || !!n.files?.some((f) => f.name.toLowerCase().includes(q))).reverse().slice(0, max) : []
