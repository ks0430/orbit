/** the tray that opens under a note: two quiet lines, no box. The status moons and Move to today (on earlier days) / Edit /
 *  Copy / Select / Delete, then the tags. */
import { LinearGradient } from "expo-linear-gradient"
import { useCallback, useEffect, useRef, useState } from "react"
import { Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type ViewInstance } from "react-native"
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { addTag, parseTags, removeTag, shownAt, startOfDay, STATUSES, withStatus, type Note } from "../lib/notes"
import { alpha, CARET, chipOn, mix, statusOn } from "../lib/themes"
import { keepOrder, trayTags, type Place } from "../lib/tray"
import { useDims } from "./compact"
import { Icon, Phase, type IconName } from "./Icon"
import { useTagColor } from "./tagColor"
import { useTheme } from "./ThemeProvider"
import { cjk, CLIP_Y, NO_RING } from "./theme"

const web = Platform.OS === "web"
const LINE = 30 // each of the two lines
const STEP = 37 // from one icon to the next: the touch targets meet in the middle (and are 40 high)
const SIDE = 10 // the last icon's target reaches past the line's end
export const TRAY_H = 2 * LINE
export const TRAY_MS = 220

export type TrayHandlers = {
  /** the place (see lib/tray) whose tray is open */
  tray: string | null
  setTray: (key: string | null) => void
  /** called while it grows, to keep it in sight */
  onTrayGrow: (box: ViewInstance | null) => void
  /** apps: a touch that began in the tray is not a tap away from it */
  onTrayTouch: () => void
  recent: string[]
  /** writes the note's new status or words; when that takes it away from `place` the tray closes first */
  onChange: (before: Note, after: Note, place: Place) => void
  /** a note on an earlier day goes to the end of today (the tray closes first: the note leaves this day) */
  onMove: (n: Note) => void
  onEdit: (n: Note) => void
  onCopy: (n: Note) => void
  onSelect: (n: Note) => void
  onDelete: (n: Note) => void
}

/** web: a browser tooltip for an icon without a word */
export const tip = (label: string) => (web ? { ref: (el: unknown) => (el as HTMLElement | null)?.setAttribute?.("title", label) } : null)

/** opens and closes the space under the note. `lift` = how much of the row's own bottom space the tray moves up into */
export function NoteTray({ note, h, place, lift = 0, after = 0 }: { note: Note; h: TrayHandlers; place: Place; lift?: number; after?: number }) {
  const open = h.tray === place.key
  const [mounted, setMounted] = useState(false)
  if (open && !mounted) setMounted(true)
  return mounted ? <Box open={open} gone={() => setMounted(false)} note={note} h={h} place={place} lift={lift} after={after} /> : null
}

function Box({ open, gone, note, h, place, lift, after }: { open: boolean; gone: () => void; note: Note; h: TrayHandlers; place: Place; lift: number; after: number }) {
  const p = useSharedValue(0)
  const box = useRef<ViewInstance>(null)
  useEffect(() => {
    p.value = withTiming(open ? 1 : 0, { duration: TRAY_MS, easing: Easing.out(Easing.cubic) }, (done) => { if (done && !open) runOnJS(gone)() })
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const full = TRAY_H + after
  const st = useAnimatedStyle(() => ({ height: lift + (full - lift) * p.value, opacity: p.value }))
  return (
    <Animated.View ref={box as any} {...({ dataSet: { tray: "1" } } as object)} pointerEvents={open ? "auto" : "none"} aria-hidden={!open} onLayout={() => open && h.onTrayGrow(box.current)} onTouchStart={web ? undefined : h.onTrayTouch}
      style={[CLIP_Y, { marginTop: -lift, marginHorizontal: -SIDE, paddingHorizontal: SIDE }, st]}>
      <Lines note={note} h={h} place={place} />
    </Animated.View>
  )
}

function Act({ icon, label, onPress, danger, w = STEP }: { icon: IconName; label: string; onPress: () => void; danger?: boolean; w?: number }) {
  const th = useTheme()
  const [hot, setHot] = useState(false) // the danger colour only once the mouse or finger is on it
  return (
    <Pressable {...tip(label)} onPress={onPress} onHoverIn={() => setHot(true)} onHoverOut={() => setHot(false)} onPressIn={() => setHot(true)} onPressOut={() => setHot(false)} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ width: w, height: 40, marginVertical: -5, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 }, NO_RING]}>
      <Icon name={icon} size={17} sw={1.5} color={hot ? (danger ? th.danger : th.ink) : th.sub} />
    </Pressable>
  )
}

/** wide screens: "→| Today" as a small outlined pill (phones have no room for the word: the icon alone, see Lines) */
function MovePill({ label, word, onPress }: { label: string; word: string; onPress: () => void }) {
  const th = useTheme()
  const { font } = useT()
  const [hot, setHot] = useState(false)
  const c = hot ? th.ink : th.sub
  return (
    <Pressable {...tip(label)} onPress={onPress} onHoverIn={() => setHot(true)} onHoverOut={() => setHot(false)} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [{ height: 40, marginVertical: -5, paddingRight: 8, justifyContent: "center", opacity: pressed ? 0.6 : 1 }, NO_RING]}>
      <View style={{ height: 26, borderRadius: 13, borderWidth: 1, borderColor: alpha(th.ink, hot ? 0.4 : 0.22), paddingLeft: 9, paddingRight: 11, flexDirection: "row", alignItems: "center", gap: 5 }}>
        <Icon name="toDay" size={15} sw={1.5} color={c} />
        <Text selectable={false} style={font(500, 13, { color: c, lineHeight: 18 })}>{word}</Text>
      </View>
    </Pressable>
  )
}

const PILL = { height: 28, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 } as const

/** a tag to choose: a thin outline; on the note = filled, with a tick (in the tag's colour when it has one) */
function Pill({ tag, on }: { tag: string; on: boolean }) {
  const th = useTheme()
  const { fill, text } = chipOn(useTagColor()(tag), th, true)
  return (
    <View style={[PILL, on ? { backgroundColor: fill, borderColor: fill } : { borderColor: alpha(th.ink, 0.22) }]}>
      {on && <View style={{ marginLeft: -3 }}><Icon name="check" size={12} sw={2.6} color={text} /></View>}
      <Text selectable={false} style={cjk(500, 13, { color: on ? text : th.sub, lineHeight: 20 })}>{tag}</Text>
    </View>
  )
}

function Lines({ note: saved, h, place }: { note: Note; h: TrayHandlers; place: Place }) {
  const { t, font } = useT()
  const th = useTheme()
  const { phone, w: winW } = useDims()
  // only a note on a day before today can be moved to today. Phones: five icons in the room of four, so they stand closer
  // (28 each on a 360 wide screen, the full 37 from 400 on): the status word beside them still has to fit, in Classic's List too
  const past = shownAt(saved) < startOfDay(Date.now())
  const step = past && phone ? Math.max(28, Math.min(STEP, 28 + Math.floor((winW - 360) / 4.5))) : STEP
  const [ahead, setAhead] = useState<Note | null>(null) // a change that closes the tray shows here before it is written
  useEffect(() => setAhead(null), [saved])
  const note = ahead ?? saved
  const own = parseTags(note.body), has = new Set(own.map((x) => x.toLowerCase()))
  const [tags, setTags] = useState(() => trayTags(own, h.recent))
  useEffect(() => setTags((x) => keepOrder(x, parseTags(note.body))), [note.body])
  const change = (after: Note) => { setAhead(after); h.onChange(saved, after, place) }
  const toggle = (tag: string) => change({ ...note, body: has.has(tag.toLowerCase()) ? removeTag(note.body, tag) : addTag(note.body, tag) })

  const [fresh, setFresh] = useState<string | null>(null)
  const closed = useRef(false) // Enter also blurs the field: add the tag only once
  const added = useRef(false) // a new tag goes to the end of the line: scroll there
  const addNew = () => {
    if (closed.current) return
    closed.current = true
    const x = (fresh ?? "").trim().replace(/^#/, "").replace(/\s+/g, "")
    if (x && !has.has(x.toLowerCase())) { added.current = !tags.some((y) => y.toLowerCase() === x.toLowerCase()); toggle(x) }
    setFresh(null)
  }

  // the right edge fades while there are more tags that way
  const row = useRef<ScrollViewInstance>(null)
  const size = useRef({ w: 0, all: 0, x: 0 })
  const [more, setMore] = useState(false)
  const measure = useCallback((x: Partial<typeof size.current>) => {
    const s = Object.assign(size.current, x)
    setMore(s.all - s.w - s.x > 4)
  }, [])
  const solid = !web && th.surface === "flat" && th.bgMode !== "photo"
  const grey = mix(th.ink, th.bg, 0.66), line = alpha(th.ink, 0.32)
  return (
    <View style={{ height: TRAY_H }}>
      <View style={{ height: LINE, flexDirection: "row", alignItems: "center" }}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t.statusLabel} style={{ flexDirection: "row", marginLeft: -SIDE }}>
          {STATUSES.map((s) => {
            const on = note.status === s, c = statusOn(s, th)
            return (
              // tapping the chosen one again takes the status off
              <Pressable key={s} {...tip(t.status[s])} onPress={() => change(withStatus(note, on ? undefined : s, Date.now()))} accessibilityRole="radio" aria-checked={on} accessibilityLabel={t.status[s]}
                style={({ pressed }) => [{ height: 40, marginVertical: -5, paddingHorizontal: SIDE + 0.5, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Phase r={6.25} f={STATUS_PHASE[s]} color={on ? c.moon : grey} ring={on ? c.moon : grey} />
                {on && <Text selectable={false} style={font(500, 13, { color: c.word })}>{t.status[s]}</Text>}
              </Pressable>
            )
          })}
        </View>
        <View style={{ flex: 1 }} />
        {/* the last icon ends where the line ends, whatever the step */}
        <View style={{ flexDirection: "row", marginRight: -(step - 17) / 2 }}>
          {past && (phone ? <Act icon="toDay" label={t.moveToToday} w={step} onPress={() => h.onMove(saved)} /> : <MovePill label={t.moveToToday} word={t.today} onPress={() => h.onMove(saved)} />)}
          <Act icon="edit" label={t.edit} w={step} onPress={() => h.onEdit(saved)} />
          <Act icon="copy" label={t.copy} w={step} onPress={() => h.onCopy(saved)} />
          <Act icon="checklist" label={t.select} w={step} onPress={() => h.onSelect(saved)} />
          <Act icon="trash" label={t.delete} danger w={step} onPress={() => h.onDelete(saved)} />
        </View>
      </View>
      <View style={{ height: 40, marginVertical: -5, flexDirection: "row", alignItems: "center" }}>
        <View style={{ flexShrink: 1 }}>
          <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={t.tagsLabel}
            onLayout={(e) => measure({ w: e.nativeEvent.layout.width })} onContentSizeChange={(all) => { measure({ all }); if (added.current) row.current?.scrollToEnd({ animated: false }); added.current = false }}
            scrollEventThrottle={32} onScroll={(e) => measure({ x: e.nativeEvent.contentOffset.x })}
            style={[{ flexGrow: 0 }, web && more ? ({ maskImage: "linear-gradient(90deg,#000 calc(100% - 44px),transparent calc(100% - 7px))" } as object) : null]} contentContainerStyle={{ alignItems: "center" }}>
            {tags.map((x) => {
              const on = has.has(x.toLowerCase())
              return (
                <Pressable key={x.toLowerCase()} onPress={() => toggle(x)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={x}
                  style={({ pressed }) => [{ height: 40, justifyContent: "center", paddingRight: 8, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  <Pill tag={x} on={on} />
                </Pressable>
              )
            })}
          </ScrollView>
          {solid && more && <LinearGradient pointerEvents="none" colors={[alpha(th.page, 0), th.page]} locations={[0, 0.82]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 40 }} />}
        </View>
        {/* always in sight: after the last tag, or at the right edge when there are more than fit */}
        {fresh == null ? (
          <Pressable {...tip(`+ ${t.newTag}`)} onPress={() => { closed.current = false; setFresh("") }} accessibilityRole="button" accessibilityLabel={`+ ${t.newTag}`} hitSlop={{ right: 6 }}
            style={({ pressed }) => [{ height: 40, flexShrink: 0, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <View style={[PILL, { width: 34, paddingHorizontal: 0, justifyContent: "center", borderColor: line, borderStyle: "dashed" }]}><Icon name="plus" size={13} sw={1.8} color={th.sub} /></View>
          </Pressable>
        ) : (
          <View style={[PILL, { flexShrink: 0, borderColor: th.sub }]}>
            <TextInput autoFocus value={fresh} onChangeText={setFresh} onSubmitEditing={addNew} onBlur={addNew} returnKeyType="done" autoCapitalize="none" accessibilityLabel={t.newTag} placeholder={t.newTag} placeholderTextColor={th.sub} selectionColor={web ? undefined : CARET}
              // Esc leaves the field; the next one closes the tray
              onKeyPress={(e: any) => { if (e.nativeEvent.key === "Escape") { e.stopPropagation?.(); closed.current = true; setFresh(null) } }}
              style={[cjk(500, 13, { color: th.ink }), { width: 84, height: 20, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
          </View>
        )}
      </View>
    </View>
  )
}
