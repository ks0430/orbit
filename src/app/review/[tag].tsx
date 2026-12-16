/** Bubble review: the tag's bubble, one summary line, its notes in order; Keep / Merge / Archive */
import { router, useLocalSearchParams } from "expo-router"
import { Enter } from "../../ui/Enter"
import { useMemo, useState } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { dates } from "../../lib/i18n"
import { useT } from "../../lib/lang"
import { arcLine, dayKey, live, notesWithTag, stripTrailingTags, tagColor, tagCounts, TAG_COLORS } from "../../lib/notes"
import { useStore } from "../../lib/store"
import { Glass } from "../../ui/Glass"
import { Header, RoundButton } from "../../ui/Header"
import { usePhone } from "../../ui/compact"
import { Screen } from "../../ui/Screen"
import { Sheet, SheetAction, SheetTitle } from "../../ui/Sheet"
import { useToast } from "../../ui/Toast"
import { shade, useTagColor } from "../../ui/tagColor"
import { C, cjk, inter, T } from "../../ui/theme"

const back = () => (router.canGoBack() ? router.back() : router.replace("/board"))

export default function Review() {
  const { tag = "" } = useLocalSearchParams<{ tag: string }>()
  const s = useStore()
  const toast = useToast()
  const { t: tr, lang, font } = useT()
  const { bottom, top } = useSafeAreaInsets()
  const compact = usePhone()
  const disc = compact ? 150 : 200
  const [all, setAll] = useState(false)
  const [merge, setMerge] = useState(false)
  const notes = useMemo(() => notesWithTag(live(s.notes), tag), [s.notes, tag])
  const days = new Set(notes.map((n) => dayKey(n.created))).size
  const others = useMemo(() => tagCounts(live(s.notes)).filter((t) => t.tag.toLowerCase() !== tag.toLowerCase()), [s.notes, tag])
  // three notes that show how the idea grew: the first, one from the middle, the latest
  const key = notes.length <= 3 ? notes : [notes[0], notes[Math.floor(notes.length / 2)], notes[notes.length - 1]]
  const shown = all ? notes : key
  const line = arcLine(notes, lang)
  const color = useTagColor()(tag)
  const auto = tagColor(tag)

  const act = (what: "keep" | "archived") => {
    const undo = s.setTagState(tag, what)
    toast(what === "keep" ? tr.kept(tag) : tr.archived(tag), undo)
    back()
  }

  return (
    <Screen orbs={[{ dark: true, left: 150, top: 90, size: 220 }]}>
      <Header title={tag} left={<RoundButton icon="back" label={tr.back} onPress={back} />}
        right={<RoundButton icon="more" label={all ? tr.showKey : tr.showAll} onPress={() => setAll((x) => !x)} />} />
      <Enter scale={0.9} duration={240} style={{ position: "absolute", left: compact ? 30 : 40, top: compact ? top + 62 : 120 }}>
        <Glass radius={disc / 2} style={{ width: disc, height: disc, alignItems: "center", justifyContent: "center" }}>
          <Text style={inter(200, compact ? 44 : 56, { color: C.text, lineHeight: compact ? 46 : 58 })}>{notes.length}</Text>
          <Text numberOfLines={1} style={cjk(600, 14, { color: shade(color, 0.22), marginTop: 6, maxWidth: 170 })}>{tag}</Text>
          <Text style={[T.time, lang === "zh" && cjk(500, 11, { color: C.sub }), { marginTop: 4 }]}>{tr.days(days)}</Text>
        </Glass>
      </Enter>
      <ScrollView style={{ flex: 1, marginTop: compact ? disc + 34 : 250 }} contentContainerStyle={{ paddingHorizontal: compact ? 14 : 18, paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInDown.delay(40)}>
          <Glass radius={22} style={{ paddingVertical: 12, paddingHorizontal: 18, marginBottom: 14, flexDirection: "row", alignItems: "center" }}>
            <Text style={font(500, 10, { letterSpacing: lang === "zh" ? 0.6 : 1.6, color: C.sub, textTransform: "uppercase", marginRight: 14 })}>{tr.colour}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, flexShrink: 1 }}>
              {TAG_COLORS.map((c, i) => {
                const on = c.toLowerCase() === color.toLowerCase()
                return (
                  // the automatic colour = no stored colour, so a later palette change still applies
                  <Pressable key={c} onPress={() => s.setTagColor(tag, c === auto ? undefined : c)} hitSlop={4}
                    accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={tr.colourFor(tag, tr.colourNames[i])}
                    style={{ width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: on ? 2 : 0, borderColor: c, outlineStyle: "none" } as any}>
                    <View style={{ width: on ? 14 : 18, height: on ? 14 : 18, borderRadius: 9, backgroundColor: c }} />
                  </Pressable>
                )
              })}
            </View>
          </Glass>
        </Animated.View>
        {line !== "" && (
          <Animated.View entering={FadeInDown.delay(80)}>
            <Glass radius={24} style={{ paddingVertical: 16, paddingHorizontal: 20 }}>
              <Text style={cjk(300, 14, { color: C.text, lineHeight: 22 })}>✦ {line}</Text>
            </Glass>
          </Animated.View>
        )}
        <Animated.View entering={FadeInDown.delay(140)}>
          <Glass radius={28} style={{ paddingVertical: 8, paddingHorizontal: 20, marginTop: 20 }}>
            {shown.length === 0 && <Text style={cjk(300, 14, { color: C.sub, paddingVertical: 14 })}>{tr.noNotesWithTag}</Text>}
            {shown.map((n, i) => {
              return (
                <View key={n.id} style={{ paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: "rgba(255,255,255,0.7)" }}>
                  <Text style={lang === "zh" ? [T.time, cjk(500, 11, { color: C.sub })] : T.time}>{dates.stampShort(lang, n.created, Date.now())}</Text>
                  <Text numberOfLines={all ? undefined : 2} style={cjk(i === shown.length - 1 ? 500 : 400, 14.5, { color: C.text, marginTop: 3, lineHeight: 21.75 })}>{stripTrailingTags(n.body)}</Text>
                </View>
              )
            })}
            {!all && notes.length > 3 && (
              <Pressable onPress={() => setAll(true)} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.7)" }}>
                <Text style={font(500, 12, { color: C.sub })}>{tr.showAllN(notes.length)}</Text>
              </Pressable>
            )}
          </Glass>
        </Animated.View>
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: compact ? 14 : 18, paddingBottom: compact ? bottom + 8 : Math.max(bottom, 10) + 20, paddingTop: compact ? 8 : 10 }}>
        <Btn dark label={tr.keep} onPress={() => act("keep")} />
        <Btn label={tr.merge} onPress={() => setMerge(true)} />
        <Btn label={tr.archive} onPress={() => act("archived")} />
      </View>
      <Sheet open={merge} onClose={() => setMerge(false)}>
        <SheetTitle>{tr.mergeInto(tag)}</SheetTitle>
        <ScrollView style={{ maxHeight: 320 }}>
          {others.length === 0 && <Text style={cjk(300, 14, { color: C.sub, padding: 6 })}>{tr.noOtherTags}</Text>}
          {others.map((t) => (
            <SheetAction key={t.tag} label={`${t.tag}  ·  ${t.count}`} onPress={() => {
              setMerge(false)
              const undo = s.mergeTag(tag, t.tag)
              toast(tr.mergedInto(t.tag), undo)
              router.replace({ pathname: "/review/[tag]", params: { tag: t.tag } })
            }} />
          ))}
        </ScrollView>
      </Sheet>
    </Screen>
  )
}

function Btn({ label, onPress, dark }: { label: string; onPress: () => void; dark?: boolean }) {
  const { font } = useT()
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flex: 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
      <Glass dark={dark} radius={23} style={{ height: 46, alignItems: "center", justifyContent: "center" }}>
        <Text style={font(500, 14, { color: dark ? "#fff" : C.text })}>{label}</Text>
      </Glass>
    </Pressable>
  )
}
