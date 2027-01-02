/** The files of one chat (EV0-155), in place of its messages: every picture and file of its notes, the newest first, by
 *  day, narrowed by type (one) and by tag (any of several; the chat's own tag is left out: every note there has it).
 *  The tiles, rows, viewer and order menu are the Files page's (ui/FilesView); what is shown and the numbers on the chips
 *  are lib/gallery's. The filter itself is kept by the chat (ui/chats/ChatPane), on the web in the address. */
import { useMemo, type Ref } from "react"
import { Platform, Pressable, ScrollView, Text, View } from "react-native"
import { saidAt } from "../../lib/chats"
import { ALL_FILES, chatFiles, gather, isFileOrder, narrows, ownTags, sortItems, withTag, type ChatFilter, type ChatKind, type FileOrder } from "../../lib/gallery"
import { useT } from "../../lib/lang"
import type { Note } from "../../lib/notes"
import { alpha, softBox, statusPill } from "../../lib/themes"
import { Box, hook, useBoxed } from "../CalendarViews"
import { useDims } from "../compact"
import { FileDays, FILES_MAX_W, isLook, KindChip, OrderMenu, useFileTone, useKept, useRoom, type FilesHandle, type FileTone, type Look } from "../FilesView"
import { Icon } from "../Icon"
import { cjk, inter, NO_RING } from "../theme"

const web = Platform.OS === "web"
/** a tag's chip, and the space between two: the tags never take more than two lines */
const TAG_H = 28, TAG_GAP = 7

export function ChatFiles({ notes, shows, today, width: room, q, filter, onFilter, onNote, ctl, start }: {
  /** the chat's notes, and the tags it shows */
  notes: Note[]
  shows: string[]
  today: number
  /** the room it has */
  width: number
  /** search words: a file's name or its note's words */
  q?: string
  filter: ChatFilter
  onFilter: (f: ChatFilter) => void
  /** "Show in chat" */
  onNote: (n: Note) => void
  ctl?: Ref<FilesHandle>
  /** so many drawn from the first frame (back from a message) */
  start?: number
}) {
  const { t, font } = useT()
  const tone = useFileTone(), { on, c } = tone
  const { phone } = useDims()
  const [order, setOrder] = useKept<FileOrder>("chatFilesOrder", isFileOrder, "new")
  const [look, setLook] = useKept<Look>("filesLook", isLook, "words")
  const own = useMemo(() => ownTags(shows, notes), [shows, notes])
  const all = useMemo(() => gather(notes, q, saidAt), [notes, q])
  const got = useMemo(() => chatFiles(all, own, filter), [all, own, filter])
  const items = useMemo(() => (order === "new" ? got.items : sortItems(got.items, order)), [got, order])
  const inChat = useMemo(() => ({ own }), [own])
  const padIn = useBoxed() ? (phone ? 12 : 22) : 0
  const [width, measure] = useRoom(Math.min(room, FILES_MAX_W) - 2 * padIn)

  const name = (k: ChatKind) => (k === "all" || k === "pictures" ? t.gallery.kinds[k] : t.chats.filesOnly[k])
  const tags = got.tags.length > 0 || filter.untagged
  // phones: one line that scrolls; wide: they wrap, and from the third line on the two lines scroll
  const chips = <>
    {got.tags.map((x) => <TagChip key={x.tag.toLowerCase()} tone={tone} k={x.tag} label={`#${x.tag}`} n={x.n} on={x.on} onPress={() => onFilter(withTag(filter, x.tag))} />)}
    {(got.untagged > 0 || filter.untagged) && <TagChip tone={tone} k="" label={t.noTag} n={got.untagged} on={filter.untagged} onPress={() => onFilter({ ...filter, untagged: !filter.untagged })} />}
  </>
  const group = { ...hook({ filetags: "1" }), role: "group", "aria-label": t.chats.fileTags } as object

  if (!all.length && !q && !narrows(filter)) return (
    <View {...hook({ files: "chat", filesempty: "none" })} style={{ alignItems: "center", paddingTop: phone ? 90 : 120, paddingHorizontal: 20 }}>
      <Icon name="folder" size={34} sw={1.3} color={c.sub} />
      <Text style={font(500, phone ? 16 : 17, { color: on.ink, marginTop: 14, textAlign: "center" })}>{t.chats.noFiles}</Text>
    </View>
  )
  return (
    <View {...hook({ files: "chat" })} style={{ width: "100%", maxWidth: FILES_MAX_W, paddingBottom: 8 }}>
      <Box style={{ paddingHorizontal: padIn, paddingTop: phone ? 12 : 16, paddingBottom: phone ? 12 : 22 }}>
        <View onLayout={measure}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: phone ? 6 : 10 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" {...hook({ filekinds: "1" })} style={{ flexGrow: 0, flexShrink: 1 }}>
              <View accessibilityRole="tablist" accessibilityLabel={t.gallery.kindsLabel} style={{ flexDirection: "row", alignItems: "center", gap: phone ? 6 : 4 }}>
                {got.kinds.map((x) => <KindChip key={x.kind} tone={tone} k={x.kind} label={name(x.kind)} n={x.n} on={x.kind === filter.kind} onPress={() => onFilter({ ...filter, kind: x.kind })} />)}
              </View>
            </ScrollView>
            <View style={{ flex: 1 }} />
            <OrderMenu tone={tone} order={order} setOrder={setOrder} look={look} setLook={setLook} />
          </View>
          {tags && (phone ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, marginTop: 2, marginBottom: 2 }}>
              <View {...group} style={{ flexDirection: "row", gap: TAG_GAP }}>{chips}</View>
            </ScrollView>
          ) : (
            <ScrollView nestedScrollEnabled style={{ flexGrow: 0, maxHeight: 2 * TAG_H + TAG_GAP, marginBottom: 4 }}>
              <View {...group} style={{ flexDirection: "row", flexWrap: "wrap", gap: TAG_GAP }}>{chips}</View>
            </ScrollView>
          ))}
          {items.length ? (
            <FileDays tone={tone} ctl={ctl} items={items} today={today} width={width} look={look} sig={`${JSON.stringify(filter)}|${order}|${q ?? ""}`} start={start} onNote={onNote} chat={inChat} />
          ) : (
            <View {...hook({ filesempty: q ? "search" : "filter" })} accessibilityLiveRegion="polite" style={{ alignItems: "center", paddingVertical: 40 }}>
              <Text style={cjk(400, 15, { color: c.sub, textAlign: "center" })}>{q && !all.length ? t.gallery.nothingFound : t.chats.noMatch}</Text>
              {narrows(filter) && (
                <Pressable onPress={() => onFilter(ALL_FILES)} accessibilityRole="button" {...hook({ filesclear: "1" })}
                  style={({ pressed }) => [{ marginTop: 16, height: 38, paddingHorizontal: 18, borderRadius: 19, justifyContent: "center", backgroundColor: alpha(on.ink, on.dark ? 0.1 : 0.06), opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  <Text style={font(500, 13.5, { color: on.ink })}>{t.chats.clearFilters}</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </Box>
    </View>
  )
}

/** a button that stays pressed: what the web and the apps' screen readers each know */
export const pressedState = (on: boolean) => (web ? { "aria-pressed": on } : { accessibilityState: { selected: on } })

/** a tag with its number; chosen: in the blue, with an x. Smaller than the types, so the two rows tell apart */
function TagChip({ tone: { on, c }, k, label, n, on: sel, onPress }: { tone: FileTone; k: string; label: string; n: number; on: boolean; onPress: () => void }) {
  const soft = softBox(on), blue = statusPill("doing", { ...on, classic: null }) // the blue, in Classic too
  return (
    <Pressable onPress={onPress} accessibilityRole="button" {...pressedState(sel)} accessibilityLabel={`${label}, ${n}`} hitSlop={{ top: 4, bottom: 4 }} {...hook({ filetag: k || "none" })}
      style={({ pressed }) => [{ height: TAG_H, maxWidth: 240, paddingHorizontal: 11, borderRadius: TAG_H / 2, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.6 : 1 },
        sel ? { backgroundColor: blue.fill } : soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: alpha(on.ink, 0.28) }, web && ({ userSelect: "none" } as object), NO_RING]}>
      <Text numberOfLines={1} style={cjk(500, 13, { color: sel ? blue.word : on.ink, flexShrink: 1 })}>{label}</Text>
      {sel ? <Icon name="close" size={11} sw={2.2} color={blue.word} /> : <Text style={inter(400, 12.5, { color: c.sub, fontVariant: ["tabular-nums"] })}>{n}</Text>}
    </Pressable>
  )
}
