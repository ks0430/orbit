/** a note's options on wide screens: one strip that floats just above the writing box while a note is picked (a long
 *  press, a drag to the left with the mouse, or its "…"), in sight however long the note is and wherever the list is
 *  scrolled. Line 1: the status (To do / Doing / Done) and Edit · Copy · Select text · Select notes · Move to today
 *  (earlier days) · Delete; line 2: the tags. The picked note is tinted meanwhile (NoteRow). The actions are icons with their
 *  names on hover; the status keeps its words where they fit. Phones and the apps show the same options as a sheet from the bottom (ui/NoteSheet); what both
 *  offer and do is here: useOptions, Pill, NewTag. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type StyleProp, type ViewInstance, type ViewStyle } from "react-native"
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { CAN_ATTACH } from "../lib/fileIO"
import { addTag, parseTags, removeTag, shownAt, startOfDay, STATUSES, withStatus, type Note } from "../lib/notes"
import { contrast } from "../lib/colour"
import { alpha, CARET, chipOn, inkOn, mix, sheetTone, statusOn } from "../lib/themes"
import { keepOrder, trayTags, type Place } from "../lib/tray"
import { Icon, Phase, type IconName } from "./Icon"
import { backing, Frosted } from "./Sheet"
import { useTagColor } from "./tagColor"
import { OnTone, useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"
import { KEYBOARD } from "../lib/keyboard"

const web = Platform.OS === "web"
export const TRAY_MS = 220
const LINE = 36, TAGS = 28, BETWEEN = 10 // the two lines and the space between them
/** the strip's height */
export const TRAY_H = 2 * 11 + LINE + BETWEEN + TAGS
/** between the strip and the writing box */
export const TRAY_GAP = 10
const EASE = Easing.out(Easing.cubic)

export type TrayHandlers = {
  /** the place (see lib/tray) whose options are open */
  tray: string | null
  /** opens the options of the note at this place (or moves them there); null closes them. `row` = the note as drawn */
  setTray: (place: Place | null, note?: Note, row?: ViewInstance | null) => void
  recent: string[]
  /** writes the note's new status or words; when that takes it away from `place` the strip closes first */
  onChange: (before: Note, after: Note, place: Place) => void
  /** a note on an earlier day goes to the end of today (the strip closes first: the note leaves this day) */
  onMove: (n: Note) => void
  onEdit: (n: Note) => void
  /** web: choose files to add to the note (ui/Attach: useAddToNote) */
  onAttach?: (n: Note) => void
  onCopy: (n: Note) => void
  onSelect: (n: Note) => void
  /** the note's words on a page of their own, to select a part of them (ui/TextPage) */
  onText: (n: Note) => void
  /** its day, clock time and repeat: the "Date & repeat" sheet (ui/PlanSheet) */
  onPlan: (n: Note) => void
  /** important, or not any more */
  onStar: (n: Note) => void
  onDelete: (n: Note) => void
}

// is the strip open? What else floats over the end of the page (the toast) stands clear of it
let up = false
const watchers = new Set<() => void>()
const setUp = (v: boolean) => { if (v !== up) { up = v; watchers.forEach((f) => f()) } }
const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f) } }
export const useTrayUp = () => useSyncExternalStore(watch, () => up, () => false)

/** web: a browser tooltip for an icon without a word */
export const tip = (label: string) => (web ? { ref: (el: unknown) => (el as HTMLElement | null)?.setAttribute?.("title", label) } : null)

/** the floating strip: a popup over the notes, nothing in the list moves for it. `at` = the picked note and where it is
 *  drawn (null = closed: it fades out with what it showed last); `style` = where it stands across the notes' area;
 *  `top` = how far down it stands when not in its usual place just above the writing box (lib/tray: stripTop) */
export function TrayStrip({ at, h, style, top = null }: { at: { note: Note; place: Place } | null; h: TrayHandlers; style?: StyleProp<ViewStyle>; top?: number | null }) {
  const open = !!at
  const last = useRef(at)
  if (at) last.current = at
  const [mounted, setMounted] = useState(false)
  if (open && !mounted) setMounted(true)
  const x = last.current
  return mounted && x ? <Strip open={open} gone={() => setMounted(false)} note={x.note} place={x.place} h={h} style={style} top={top} /> : null
}

function Strip({ open, gone, note, place, h, style, top }: { open: boolean; gone: () => void; note: Note; place: Place; h: TrayHandlers; style?: StyleProp<ViewStyle>; top: number | null }) {
  const page = useTheme()
  const { t } = useT()
  const p = useSharedValue(0)
  useEffect(() => {
    p.value = withTiming(open ? 1 : 0, { duration: TRAY_MS, easing: EASE }, (done) => { if (done && !open) runOnJS(gone)() })
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const low = top == null // in its usual place, where the toast would stand on it
  useEffect(() => { setUp(open && low); return () => setUp(false) }, [open, low])
  const st = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 10 }] }))
  const [w, setW] = useState(0)
  const pad = 14
  return (
    <Animated.View {...({ dataSet: { tray: "1" } } as object)} accessibilityRole="toolbar" accessibilityLabel={t.noteOptions} pointerEvents={open ? "auto" : "none"} aria-hidden={!open}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ position: "absolute", zIndex: 5 }, low ? { bottom: TRAY_GAP } : { top: top! }, style, st]}>
      <Float>
        <OnTone tone={sheetTone(page)}>
          <View style={{ paddingHorizontal: pad, paddingVertical: 11, height: TRAY_H }}>
            {/* a new note = a new strip: its tags in their own order, nothing left over from the last one */}
            {w > 0 && <Lines key={place.key} note={note} h={h} place={place} width={w - 2 * pad} />}
          </View>
        </OnTone>
      </Float>
    </Animated.View>
  )
}

const LIGHT_SHADOW = "0px 0px 0px 1px rgba(28,31,36,0.08), 0px 8px 28px rgba(20,24,32,0.20)"
const DARK_SHADOW = "0px 0px 0px 1px rgba(255,255,255,0.10), 0px 12px 32px rgba(0,0,0,0.45)"
/** the strip's panel: the theme's sheet surface (white, or a lifted dark; glass in the glass themes) with a soft shadow */
function Float({ children }: { children: ReactNode }) {
  const th = useTheme()
  const dark = th.classic?.panel.dark ?? th.dark
  const shadow = { boxShadow: dark ? DARK_SHADOW : LIGHT_SHADOW }
  if (th.surface === "glass") return <Frosted radius={20} style={[backing(th), shadow]}>{children}</Frosted>
  return <View style={[{ borderRadius: 20, backgroundColor: th.sheet }, shadow]}>{children}</View>
}

const seen = new Map<string, number>() // how wide a word is, once it has been measured
const guess = (s: string) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 12.8 : 7.2), 0)
/** how wide the words beside the icons would be: measured on a ruler nobody sees (a guess until then) */
function useWordWidths(words: string[]) {
  const { font, lang } = useT()
  const k = `${lang}${useTheme().classic ? "c" : ""}|`
  const [, draw] = useState(0)
  const ruler = (
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={[{ position: "absolute", left: 0, bottom: 0, opacity: 0 }, web && ({ visibility: "hidden" } as object)]}>
      {words.map((s) => (
        <Text key={s} numberOfLines={1} selectable={false} style={[font(500, 12.5), { alignSelf: "flex-start" }]}
          onLayout={(e) => { const x = Math.ceil(e.nativeEvent.layout.width) + 1; if (x > 1 && seen.get(k + s) !== x) { seen.set(k + s, x); draw((n) => n + 1) } }}>{s}</Text>
      ))}
    </View>
  )
  return { width: (s: string) => seen.get(k + s) ?? guess(s) + 2, ruler }
}

const SEG = 34 // a status without its word
/** an action is its icon alone; its name shows on hover (and to screen readers) */
function Act({ icon, label, onPress, danger, w, on }: { icon: IconName; label: string; onPress: () => void; danger?: boolean; w: number; /** a switch (Important): is it on? */ on?: boolean }) {
  const th = useTheme()
  const [hot, setHot] = useState(false) // the danger colour only once the mouse or finger is on it
  const c = hot && danger ? th.danger : th.ink
  return (
    <Pressable {...tip(label)} onPress={onPress} onHoverIn={() => setHot(true)} onHoverOut={() => setHot(false)} onPressIn={() => setHot(true)} onPressOut={() => setHot(false)} accessibilityRole="button" accessibilityLabel={label} {...(on == null ? null : { "aria-pressed": on })}
      style={({ pressed }) => [{ height: 32, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: pressed ? 0.55 : 1, backgroundColor: hot ? alpha(c, th.dark ? 0.12 : 0.07) : "transparent", width: w }, NO_RING]}>
      <Icon name={icon} size={18} sw={1.5} color={c} />
    </Pressable>
  )
}

/** the sheet's chips */
const BIG = 32
/** a tag chip `h` high: one round line around a word */
const pill = (h: number) => ({ height: h, borderRadius: h / 2, borderWidth: 1, paddingHorizontal: h > TAGS ? 14 : 12, flexDirection: "row", alignItems: "center", gap: 5 }) as const

/** a tag to choose: a thin outline; on the note = filled, with a tick (in the tag's colour when it has one). `big` = the
 *  sheet's chip, for a finger */
export function Pill({ tag, on, big }: { tag: string; on: boolean; big?: boolean }) {
  const th = useTheme()
  // its own colour when it has one; else a quiet grey (not the ink: the options are no place for a black blot)
  const c = useTagColor()(tag), grey = mix(th.sub, th.bg, 0.2)
  const { fill, text } = c ? chipOn(c, th, true) : { fill: grey, text: contrast(th.bg, grey) >= 4.5 ? th.bg : inkOn(grey) }
  return (
    <View style={[pill(big ? BIG : TAGS), on ? { backgroundColor: fill, borderColor: fill } : { borderColor: alpha(th.ink, th.dark ? 0.28 : 0.2) }]}>
      {on && <View style={{ marginLeft: -3 }}><Icon name="check" size={big ? 13 : 12} sw={2.6} color={text} /></View>}
      <Text selectable={false} numberOfLines={big ? 1 : undefined} style={[cjk(500, big ? 14 : 12.5, { color: on ? text : th.ink, lineHeight: 20 }), big && { flexShrink: 1 }]}>{tag}</Text>
    </View>
  )
}
export type Options = ReturnType<typeof useOptions>
/** what a note's options offer and do, for the strip and the sheet alike: its status, its actions and its tags */
export function useOptions(saved: Note, h: TrayHandlers, place: Place) {
  const { t } = useT()
  const [ahead, setAhead] = useState<Note | null>(null) // a change that closes the options shows here before it is written
  useEffect(() => setAhead(null), [saved])
  const note = ahead ?? saved
  const own = parseTags(note.body), has = new Set(own.map((x) => x.toLowerCase()))
  const [tags, setTags] = useState(() => trayTags(own, h.recent))
  useEffect(() => setTags((x) => keepOrder(x, parseTags(note.body))), [note.body])
  const change = (after: Note) => { setAhead(after); h.onChange(saved, after, place) }
  const tagged = (tag: string) => has.has(tag.toLowerCase())
  const toggle = (tag: string) => change({ ...note, body: tagged(tag) ? removeTag(note.body, tag) : addTag(note.body, tag) })

  // only a note on another day than today can be moved to today
  const past = startOfDay(shownAt(saved)) !== startOfDay(Date.now())
  const acts: { icon: IconName; label: string; go: () => void; danger?: boolean; /** a switch that is on */ on?: boolean }[] = [
    { icon: "edit", label: t.edit, go: () => h.onEdit(saved) },
    ...(CAN_ATTACH && h.onAttach ? [{ icon: "clip" as const, label: t.files.addFile, go: () => h.onAttach!(saved) }] : []),
    { icon: "copy", label: t.copy, go: () => h.onCopy(saved) },
    { icon: "textSelect", label: t.selectText, go: () => h.onText(saved) },
    { icon: "checklist", label: t.select, go: () => h.onSelect(saved) },
    ...(past ? [{ icon: "toDay" as const, label: t.moveToToday, go: () => h.onMove(saved) }] : []),
    { icon: "calendar", label: t.dateRepeat, go: () => h.onPlan(saved) },
    { icon: saved.star ? "starOn" : "star", label: t.important, go: () => h.onStar(saved), on: !!saved.star },
    { icon: "trash", label: t.delete, go: () => h.onDelete(saved), danger: true },
  ]

  // a new tag: "+" becomes a field to type its name in
  const [fresh, setFresh] = useState<string | null>(null)
  const closed = useRef(false) // Enter also blurs the field: add the tag only once
  const added = useRef(false) // a new tag goes to the end of the tags: the strip scrolls there
  const addNew = () => {
    if (closed.current) return
    closed.current = true
    const x = (fresh ?? "").trim().replace(/^#/, "").replace(/\s+/g, "")
    if (x && !tagged(x)) { added.current = !tags.some((y) => y.toLowerCase() === x.toLowerCase()); toggle(x) }
    setFresh(null)
  }
  return {
    note, acts, tags, tagged, toggle, added,
    /** tapping the chosen status again takes it off */
    setStatus: (s: (typeof STATUSES)[number]) => change(withStatus(note, note.status === s ? undefined : s, Date.now())),
    fresh, setFresh, addNew,
    openNew: () => { closed.current = false; setFresh("") },
    /** Esc: the field goes, nothing is added */
    dropNew: () => { closed.current = true; setFresh(null) },
  }
}

/** the last of the tags: a dashed "+", and the field it turns into for the name of a new tag */
export function NewTag({ o, big }: { o: Options; big?: boolean }) {
  const { t } = useT()
  const th = useTheme()
  const size = big ? BIG : TAGS
  if (o.fresh == null) return (
    <Pressable {...tip(`+ ${t.newTag}`)} onPress={o.openNew} accessibilityRole="button" accessibilityLabel={`+ ${t.newTag}`} hitSlop={{ right: 6 }}
      style={({ pressed }) => [{ height: big ? 42 : 40, flexShrink: 0, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <View style={[pill(size), { width: big ? 44 : size, paddingHorizontal: 0, justifyContent: "center", borderColor: alpha(th.ink, 0.35), borderStyle: "dashed" }]}><Icon name="plus" size={big ? 15 : 13} sw={1.8} color={th.sub} /></View>
    </Pressable>
  )
  return (
    <View style={[pill(size), { flexShrink: 0, borderColor: th.sub }]}>
      <TextInput {...KEYBOARD} autoFocus value={o.fresh} onChangeText={o.setFresh} onSubmitEditing={o.addNew} onBlur={o.addNew} returnKeyType="done" autoCapitalize="none" accessibilityLabel={t.newTag} placeholder={t.newTag} placeholderTextColor={th.sub} selectionColor={web ? undefined : CARET}
        // Esc leaves the field; the next one closes the options (a sheet hears the key coming up: not this one)
        onKeyPress={(e: any) => { if (e.nativeEvent.key === "Escape") { e.stopPropagation?.(); if (web) hushKeyUp(); o.dropNew() } }}
        // (a phone's browser zooms in on a field with smaller letters than 16)
        style={[cjk(500, big ? 16 : 13, { color: th.ink }), { width: big ? 112 : 84, height: big ? 24 : 20, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
    </View>
  )
}
/** web: the key that is down now comes up unheard */
function hushKeyUp() {
  const stop = (e: KeyboardEvent) => { e.stopImmediatePropagation(); done() }
  const done = () => window.removeEventListener("keyup", stop, true)
  window.addEventListener("keyup", stop, true)
  setTimeout(done, 1000)
}

function Lines({ note: saved, h, place, width }: { note: Note; h: TrayHandlers; place: Place; /** the room inside the strip */ width: number }) {
  const { t, font } = useT()
  const th = useTheme()
  const o = useOptions(saved, h, place)
  const { note, acts } = o
  // the actions are icons; the status keeps its words while they fit on the first line
  const words = useWordWidths(STATUSES.map((s) => t.status[s]))
  const between = 10
  const segWords = 6 + 2 * 4 + STATUSES.reduce((n, s) => n + 22 + 14.5 + 6 + words.width(t.status[s]), 0), segIcons = 6 + 2 * 2 + 3 * SEG
  const actIcon = 38
  const fit = segWords + acts.length * actIcon + between <= width ? "status" : "icons"
  // very narrow: the icons stand closer rather than run out of the strip
  const actW = Math.max(28, Math.min(actIcon, Math.floor((width - (fit === "icons" ? segIcons : segWords) - between) / acts.length)))
  const statusWords = fit !== "icons"

  // the right edge fades while there are more tags that way
  const row = useRef<ScrollViewInstance>(null)
  const size = useRef({ w: 0, all: 0, x: 0 })
  const [more, setMore] = useState(false)
  const measure = useCallback((x: Partial<typeof size.current>) => {
    const s = Object.assign(size.current, x)
    setMore(s.all - s.w - s.x > 4)
  }, [])
  const grey = mix(th.ink, th.bg, 0.5)
  const raised = th.dark ? mix(th.bg, "#FFFFFF", 0.16) : "#FFFFFF"
  return (
    <View style={{ height: LINE + BETWEEN + TAGS }}>
      {words.ruler}
      <View style={{ height: LINE, flexDirection: "row", alignItems: "center" }}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t.statusLabel} style={{ flexDirection: "row", flexShrink: 0, gap: statusWords ? 4 : 2, padding: 3, borderRadius: 18, backgroundColor: alpha(th.ink, th.dark ? 0.1 : 0.06) }}>
          {STATUSES.map((s) => {
            const on = note.status === s, c = statusOn(s, th)
            return (
              <Pressable key={s} {...(statusWords ? null : tip(t.status[s]))} onPress={() => o.setStatus(s)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={t.status[s]} hitSlop={{ top: 6, bottom: 6 }}
                style={({ pressed }) => [{ height: statusWords ? 28 : 30, borderRadius: 15, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: pressed ? 0.55 : 1 }, statusWords ? { paddingHorizontal: 11 } : { width: SEG },
                  on && { backgroundColor: raised, boxShadow: th.dark ? "0px 1px 2px rgba(0,0,0,0.4)" : "0px 1px 2px rgba(0,0,0,0.12)" }, NO_RING]}>
                <Phase r={6.25} f={STATUS_PHASE[s]} color={on ? c.moon : grey} ring={on ? c.moon : grey} />
                {statusWords && <Text numberOfLines={1} selectable={false} style={font(500, 12.5, { color: on ? th.ink : th.sub })}>{t.status[s]}</Text>}
              </Pressable>
            )
          })}
        </View>
        <View style={{ flex: 1, minWidth: between }} />
        <View style={{ flexDirection: "row", flexShrink: 0, marginRight: -4 }}>
          {acts.map((a) => <Act key={a.label} icon={a.icon} label={a.label} onPress={a.go} danger={a.danger} on={a.on} w={actW} />)}
        </View>
      </View>
      {/* taller than it looks, so the tags are easy to hit */}
      <View style={{ height: 40, marginTop: BETWEEN - 6, marginBottom: -6, flexDirection: "row", alignItems: "center" }}>
        <View style={{ flexShrink: 1 }}>
          <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={t.tagsLabel}
            onLayout={(e) => measure({ w: e.nativeEvent.layout.width })} onContentSizeChange={(all) => { measure({ all }); if (o.added.current) row.current?.scrollToEnd({ animated: false }); o.added.current = false }}
            scrollEventThrottle={32} onScroll={(e) => measure({ x: e.nativeEvent.contentOffset.x })}
            style={[{ flexGrow: 0 }, more ? ({ maskImage: "linear-gradient(90deg,#000 calc(100% - 44px),transparent calc(100% - 7px))" } as object) : null]} contentContainerStyle={{ alignItems: "center" }}>
            {o.tags.map((x) => {
              const on = o.tagged(x)
              return (
                <Pressable key={x.toLowerCase()} onPress={() => o.toggle(x)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={x}
                  style={({ pressed }) => [{ height: 40, justifyContent: "center", paddingRight: 7, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                  <Pill tag={x} on={on} />
                </Pressable>
              )
            })}
          </ScrollView>
        </View>
        {/* always in sight: after the last tag, or at the right edge when there are more than fit */}
        <NewTag o={o} />
      </View>
    </View>
  )
}
