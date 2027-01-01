/** every quest of the book by area, and the search in it: beside the map on wide screens, over it on phones */
import { useMemo, useState } from "react"
import { FlatList, Platform, Pressable, Text, TextInput, View } from "react-native"
import { KEYBOARD } from "../../lib/keyboard"
import { useT } from "../../lib/lang"
import { findQuests, type Book, type Quest } from "../../lib/quests"
import { CARET } from "../../lib/themes"
import { Icon } from "../Icon"
import { cjk, NO_RING } from "../theme"
import { useQuestLook } from "./look"
import { NeedRow } from "./QuestPanel"

type Line = { key: string; q?: Quest; head?: string; right?: string; note?: string }
export function QuestList({ book, typing, onPick, onClose }: { book: Book; /** opened to search */ typing: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const look = useQuestLook(), { t } = useT()
  const [words, setWords] = useState("")
  const lines = useMemo(() => {
    const found = findQuests(book, words), out: Line[] = []
    for (const a of book.areas) {
      const mine = found.filter((q) => q.area === a.id)
      if (mine.length) out.push({ key: `a:${a.id}`, head: a.name, right: `${a.done}/${a.of}` }, ...mine.map((q) => ({ key: q.id, q })))
    }
    const known = new Set(book.areas.map((a) => a.id))
    out.push(...found.filter((q) => !known.has(q.area)).map((q) => ({ key: q.id, q })))
    if (!words.trim() && book.aside.length) out.push({ key: "aside", head: t.quests.aside, note: t.quests.asideNote }, ...book.aside.map((q) => ({ key: q.id, q })))
    return out
  }, [book, words, t])
  return (
    <View {...({ dataSet: { questlist: "1" } } as object)} style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 56, paddingLeft: 20, paddingRight: 10, borderBottomWidth: 1, borderBottomColor: look.hair }}>
        <Icon name="search" size={18} sw={1.7} color={look.sub} />
        <TextInput {...KEYBOARD} autoFocus={typing} value={words} onChangeText={setWords} placeholder={t.quests.search} placeholderTextColor={look.sub} selectionColor={Platform.OS === "web" ? undefined : CARET} returnKeyType="search" autoCorrect={false}
          style={[cjk(400, 16, { color: look.ink }), { flex: 1, minWidth: 0, height: 44, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t.close} {...({ dataSet: { questbtn: "closelist" } } as object)} style={({ pressed }) => [{ width: 40, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}><Icon name="close" size={17} color={look.sub} /></Pressable>
      </View>
      <FlatList data={lines} keyExtractor={(l) => l.key} initialNumToRender={16} windowSize={7} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 40 }}
        ListEmptyComponent={<Text style={cjk(400, 15, { color: look.sub, paddingTop: 20 })}>{t.quests.noMatch}</Text>}
        renderItem={({ item: l }) => l.q ? <NeedRow q={l.q} line={46} onPress={() => onPick(l.q!.id)} /> : (
          <View style={{ paddingTop: 16, paddingBottom: 4 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Text accessibilityRole="header" style={cjk(600, 13, { color: look.ink })}>{l.head}</Text>
              {!!l.right && <Text style={cjk(400, 13, { color: look.sub, fontVariant: ["tabular-nums"] })}>{l.right}</Text>}
            </View>
            {!!l.note && <Text style={cjk(400, 12.5, { color: look.sub, marginTop: 2, lineHeight: 18 })}>{l.note}</Text>}
          </View>
        )} />
    </View>
  )
}
