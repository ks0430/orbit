/** "Select text": a note's words on a page of their own, where the system's text selection is free (on a note itself a
 *  long press opens its options, ui/NoteRow). The words stand without their Markdown marks (lib/rich: readable), as one
 *  piece of text, so a selection can run across lines; "Copy all" takes them as shown. */
import { useEffect, useState } from "react"
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import * as Clipboard from "expo-clipboard"
import { useT } from "../lib/lang"
import type { Note } from "../lib/notes"
import { readable } from "../lib/rich"
import { useBackCloses } from "../lib/webHistory"
import { Icon } from "./Icon"
import { useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"
import { useModalBar } from "./modalBar"
import { KEYBOARD } from "../lib/keyboard"

const MAX = 720

export function TextPage({ note, onClose }: { note: Note | null; onClose: () => void }) {
  const th = useTheme()
  const { t, font } = useT()
  const { top, bottom } = useSafeAreaInsets()
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const x = setTimeout(() => setCopied(false), 1600); return () => clearTimeout(x) }, [copied])
  useEffect(() => { if (!note) setCopied(false) }, [note])
  const bar = useModalBar(!!note, th.dark)
  useBackCloses(!!note, onClose)
  if (!note) return null
  const text = readable(note.body)
  const copyAll = () => { Clipboard.setStringAsync(text); setCopied(true) }
  const words = cjk(400, 17, { color: th.ink, lineHeight: 28 })
  return (
    <Modal visible={!bar.held} onShow={bar.onShow} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View {...({ dataSet: { textpage: "1" } } as object)} style={{ flex: 1, backgroundColor: th.page, paddingTop: top }}>
        <View style={{ width: "100%", maxWidth: MAX, alignSelf: "center", height: 56, paddingHorizontal: 10, flexDirection: "row", alignItems: "center" }}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t.close} hitSlop={6} style={({ pressed }) => [{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Icon name="back" size={20} color={th.ink} />
          </Pressable>
          <Text numberOfLines={1} style={[font(500, 16, { color: th.ink, marginLeft: 2 }), { flex: 1 }]}>{t.selectText}</Text>
          <Pressable onPress={copyAll} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [{ height: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: "center", backgroundColor: th.inverse.bg, opacity: pressed ? 0.7 : 1 }, NO_RING]}>
            <Text style={font(500, 13.5, { color: th.inverse.ink })}>{copied ? t.copied : t.copyAll}</Text>
          </Pressable>
        </View>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ width: "100%", maxWidth: MAX, alignSelf: "center", paddingHorizontal: 22, paddingTop: 6, paddingBottom: bottom + 40 }}>
          <Text style={font(400, 12.5, { color: th.sub, marginBottom: 14 })}>{t.selectTextNote}</Text>
          {Platform.OS === "ios"
            // iOS: a selectable Text only offers "copy all"; a read-only field lets a part be selected
            ? <TextInput {...KEYBOARD} value={text} editable={false} multiline scrollEnabled={false} style={[words, { padding: 0 }]} />
            : <Text selectable style={words}>{text}</Text>}
        </ScrollView>
      </View>
    </Modal>
  )
}
