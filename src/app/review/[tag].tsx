/** Tag page: how one idea grew. Its name and number of notes, one summary line, three key notes (or all), each with its
 *  pictures and files; Keep / Merge /
 *  Archive. The "…" sheet has the tag's colour. */
import { router, useLocalSearchParams } from "expo-router"
import { useMemo, useState } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { dates } from "../../lib/i18n"
import { useT } from "../../lib/lang"
import { arcLine, dayKey, live, notesWithTag, shownAt, stripTrailingTags, tagCounts } from "../../lib/notes"
import { plain, toggleCheck } from "../../lib/rich"
import { useStore } from "../../lib/store"
import { Backdrop } from "../../ui/Backdrop"
import { ASIDE, useDims } from "../../ui/compact"
import { Enter, pageFrom } from "../../ui/Enter"
import { NoteFiles } from "../../ui/Files"
import { Panel, Surface } from "../../ui/Glass"
import { Bar, Hero, IconButton, TitleButton, TopRow } from "../../ui/Header"
import { RichText } from "../../ui/RichText"
import { COLUMN_MAX, Screen } from "../../ui/Screen"
import { Divider, Row, Sheet, SheetTitle, useSheetTone } from "../../ui/Sheet"
import { tagTitle, useTagColor } from "../../ui/tagColor"
import { ColourSwatches } from "../../ui/TagColorPicker"
import { useOnBox, useTheme } from "../../ui/ThemeProvider"
import { useToast } from "../../ui/Toast"
import { cjk, EDGE, inter, NO_RING, small } from "../../ui/theme"

const back = () => (router.canGoBack() ? router.back() : router.replace("/board"))

export default function Review() {
  const { tag = "" } = useLocalSearchParams<{ tag: string }>()
  const s = useStore()
  const toast = useToast()
  const { t: tr, lang, font } = useT()
  const th = useTheme(), on = useOnBox() // `on`: what stands on the Surface (Classic: a box)
  const tone = useSheetTone()
  const { bottom } = useSafeAreaInsets()
  const { w, phone, short, aside } = useDims()
  const [all, setAll] = useState(false)
  useState(() => pageFrom("review")) // not in the title row: the page opened after it fades in where it stands
  const [merge, setMerge] = useState(false)
  const [more, setMore] = useState(false)
  const notes = useMemo(() => notesWithTag(live(s.notes), tag), [s.notes, tag])
  const days = new Set(notes.map((n) => dayKey(shownAt(n)))).size
  const others = useMemo(() => tagCounts(live(s.notes)).filter((t) => t.tag.toLowerCase() !== tag.toLowerCase()), [s.notes, tag])
  // three notes that show how the idea grew: the first, one from the middle, the latest
  const key = notes.length <= 3 ? notes : [notes[0], notes[Math.floor(notes.length / 2)], notes[notes.length - 1]]
  const shown = all ? notes : key
  const line = arcLine(notes, lang)
  const color = tagTitle(useTagColor()(tag), th)
  const unit = tr.notesDays(notes.length, days)

  const act = (what: "keep" | "archived") => {
    const undo = s.setTagState(tag, what)
    toast(what === "keep" ? tr.kept(tag) : tr.archived(tag), undo)
    back()
  }
  const moreBtn = <IconButton icon="more" label={tr.colour} onPress={() => setMore(true)} />
  const textW = phone ? undefined : aside && th.element ? Math.min(w, COLUMN_MAX) - 2 * EDGE - ASIDE : 720

  return (
    <Screen balls="recap">
      {phone ? <Bar back={back} right={moreBtn} /> : (
        <TopRow left={<View style={{ flexDirection: "row", alignItems: "center", marginLeft: th.classic ? 0 : -9, gap: th.classic ? 14 : 4 }}><IconButton icon="back" label={tr.back} onPress={back} /><TitleButton big={tag} /></View>} right={moreBtn} />
      )}
      <View style={{ flex: 1 }}>
        {aside && <Backdrop place="aside" />}
        <ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
          <View style={textW ? { maxWidth: textW } : null}>
            {phone ? <Hero title={tag} color={color} number={String(notes.length)} unit={unit} /> : (
              <>
                <Text style={inter(th.classic ? 200 : 600, 72, { color: th.ink, letterSpacing: -3.2, lineHeight: 76, marginTop: 18 })}>{notes.length}</Text>
                <Text style={font(400, 14, { color: th.sub, marginTop: 5 })}>{unit}</Text>
              </>
            )}
            <Enter dy={8} duration={260} layer={false} style={{ marginTop: short ? 14 : 22 }}>
              {line !== "" && <Text style={cjk(400, 15.5, { color: th.sub, lineHeight: 23.25 })}>{line}</Text>}
              <Divider gap={short ? 12 : 16} />
              <Surface pad={10}>
                {shown.length === 0 && <Text style={cjk(400, 15.5, { color: on.sub, paddingVertical: 8 })}>{tr.noNotesWithTag}</Text>}
                {shown.map((n) => {
                  const text = stripTrailingTags(n.body)
                  return (
                    <View key={n.id} style={{ paddingVertical: short ? 8 : 11 }}>
                      <Text style={[small(on.sub, { marginBottom: 5 }), lang === "zh" && cjk(400, 12)]}>{dates.dayTime(lang, shownAt(n))}</Text>
                      {all ? <RichText text={text || n.body} size={15.5} done={n.status === "done"} onCheck={(line) => s.edit(n.id, toggleCheck(n.body, line))} />
                        : (text.trim() !== "" || !n.files?.length) && <Text numberOfLines={2} style={cjk(400, 15.5, { color: on.ink, lineHeight: 23.25 })}>{plain(text || n.body)}</Text>}
                      {!!n.files?.length && <NoteFiles note={n} tone={on} top={text.trim() ? 8 : 2} />}
                    </View>
                  )
                })}
                {notes.length > 3 && (
                  <Pressable onPress={() => setAll(!all)} accessibilityRole="button" style={({ pressed }) => [{ paddingVertical: 11, alignSelf: "flex-start", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                    <Text style={font(400, 13, { color: on.sub })}>{all ? tr.showKey : tr.showAllN(notes.length)}</Text>
                  </Pressable>
                )}
              </Surface>
            </Enter>
          </View>
        </ScrollView>
      </View>
      {th.classic ? (
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: phone ? 14 : 18, paddingTop: 10, paddingBottom: phone ? bottom + 8 : Math.max(bottom, 10) + 20 }}>
          <GlassAct smoke label={tr.keep} onPress={() => act("keep")} />
          <GlassAct label={tr.merge} onPress={() => setMerge(true)} />
          <GlassAct label={tr.archive} onPress={() => act("archived")} />
        </View>
      ) : <View style={{ paddingHorizontal: EDGE }}>
        <View style={{ borderTopWidth: 1, borderTopColor: th.hair, flexDirection: "row", justifyContent: phone ? "space-between" : "flex-start", gap: phone ? 0 : 36, paddingHorizontal: phone ? 10 : 0, paddingTop: 6, paddingBottom: bottom + (phone ? (short ? 8 : 14) : 18) }}>
          <Act strong label={tr.keep} onPress={() => act("keep")} />
          <Act label={tr.merge} onPress={() => setMerge(true)} />
          <Act label={tr.archive} onPress={() => act("archived")} />
        </View>
      </View>}
      <Sheet open={merge} onClose={() => setMerge(false)}>
        <SheetTitle>{tr.mergeInto(tag)}</SheetTitle>
        {others.length === 0 && <Text style={cjk(400, 15, { color: tone.sub, paddingVertical: 8 })}>{tr.noOtherTags}</Text>}
        {others.map((t) => (
          <Row key={t.tag} compact={!phone} label={t.tag} right={String(t.count)} onPress={() => {
            setMerge(false)
            const undo = s.mergeTag(tag, t.tag)
            toast(tr.mergedInto(t.tag), undo)
            router.replace({ pathname: "/review/[tag]", params: { tag: t.tag } })
          }} />
        ))}
      </Sheet>
      <Sheet open={more} onClose={() => setMore(false)}>
        <Text style={[small(tone.sub, { marginBottom: 12 }), lang === "zh" && cjk(400, 12)]}>{tr.pickColour(tag)}</Text>
        <ColourSwatches tag={tag} size={28} />
        {notes.length > 3 && (
          <>
            <Divider gap={16} />
            <Row compact={!phone} label={all ? tr.showKey : tr.showAll} onPress={() => { setAll(!all); setMore(false) }} />
          </>
        )}
      </Sheet>
    </Screen>
  )
}

/** Classic: the same three as glass buttons */
function GlassAct({ label, onPress, smoke }: { label: string; onPress: () => void; smoke?: boolean }) {
  const { font } = useT()
  const { panel, smoke: dark } = useTheme().classic!
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, transform: [{ scale: pressed ? 0.96 : 1 }] }, NO_RING]}>
      <Panel smoke={smoke} radius={23} style={{ height: 46, alignItems: "center", justifyContent: "center" }}><Text style={font(500, 14, { color: (smoke ? dark : panel).ink })}>{label}</Text></Panel>
    </Pressable>
  )
}

function Act({ label, onPress, strong }: { label: string; onPress: () => void; strong?: boolean }) {
  const { font } = useT()
  const t = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ height: 44, paddingHorizontal: 4, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={font(strong ? 600 : 400, 15.5, { color: strong ? t.ink : t.sub })}>{label}</Text>
    </Pressable>
  )
}
