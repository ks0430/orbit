/** Timeline: Day (List / Sessions / Tags / Chat), Week, Month. Swipe left / right for the next / previous day, week or month. */
import * as Clipboard from "expo-clipboard"
import { router, useLocalSearchParams } from "expo-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { Keyboard, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View, type ScrollViewInstance } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { Easing, FadeIn, FadeInLeft, FadeInRight, FadeOut, LayoutAnimationConfig, runOnJS } from "react-native-reanimated"
import { tidyDraft } from "../lib/compose"
import { DAY_VIEWS, initialDayView, type DayView } from "../lib/dayView"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { prefs } from "../lib/prefs"
import { plain, toggleCheck } from "../lib/rich"
import { useStore } from "../lib/store"
import {
  addDays, addTag, dayKey, filterNotes, filterSessions, filterTagGroups, live, nextStatus, notesOnDay, parseDayKey, parseTags, removeTag, sessions as toSessions,
  sortNotes, startOfDay, stripTrailingTags, tagCounts, tagGroups, toggleFilter, toggleGroup, withAutoTags, week, withStatus, STATUSES, type Note, type Status,
} from "../lib/notes"
import type { OrbSpec } from "../ui/Background"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { usePhone } from "../ui/compact"
import { Composer } from "../ui/Composer"
import { DayChat, DayList, DaySessions, DayTags, useDaySessionOpen, type RowHandlers } from "../ui/DayViews"
import { Glass } from "../ui/Glass"
import { DateButton, Header, RoundButton, Segmented, TopRow, TOP_ROW_H } from "../ui/Header"
import { Icon, type IconName } from "../ui/Icon"
import { Menu, PickMenu } from "../ui/Menu"
import { FilterChips, FilterStrip, TagFilterMenu } from "../ui/TagFilter"
import { chipColors, useTagColor } from "../ui/tagColor"
import { Screen } from "../ui/Screen"
import { Divider, Sheet, SheetAction, SheetTitle } from "../ui/Sheet"
import { useToast } from "../ui/Toast"
import { C, cjk, inter, T } from "../ui/theme"
import { MonthView, WeekView } from "../ui/ZoomViews"

type Scope = "day" | "week" | "month"

const NO_RING = Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null

const ORBS: Record<string, OrbSpec[]> = {
  list: [{ left: -90, top: 240, size: 280 }, { dark: true, right: -70, top: 470, size: 240 }],
  sessions: [{ dark: true, right: -80, top: 220, size: 260 }, { left: -60, top: 560, size: 220 }],
  tags: [{ dark: true, right: -80, top: 220, size: 260 }, { left: -60, top: 560, size: 220 }],
  chat: [{ dark: true, left: -70, top: 430, size: 230 }, { right: -80, top: 200, size: 240 }],
  week: [{ left: -90, top: 160, size: 260 }],
  month: [{ dark: true, right: -90, top: 560, size: 260 }],
}

export default function Timeline() {
  const s = useStore()
  const toast = useToast()
  const { t, lang } = useT()
  const params = useLocalSearchParams<{ date?: string; view?: string; scope?: string; session?: string }>()
  const today = startOfDay(Date.now())
  const [date, setDate] = useState(() => (params.date && parseDayKey(params.date)) || today)
  const [scope, setScope] = useState<Scope>((["day", "week", "month"].includes(params.scope ?? "") ? params.scope : "day") as Scope)
  const [view, setView] = useState<DayView>(() => initialDayView(params.view, null))
  const [dir, setDir] = useState(0)
  const [wantSession, setWantSession] = useState<string | null>(params.session ?? null)
  const [draft, setDraft] = useState("")
  const [editing, setEditing] = useState<Note | null>(null)
  const [sheet, setSheet] = useState<Note | null>(null)
  const [quickFor, setQuickFor] = useState<string | null>(null)
  const [search, setSearch] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[] | null>(null) // select mode (bulk delete): null = off
  // the tag filter: global (every day / week / month view), notes with ANY of these tags; [] = off
  const [filter, setFilterRaw] = useState<string[]>([])
  const [filterMenu, setFilterMenu] = useState(false)
  const scroll = useRef<ScrollViewInstance>(null)
  const phone = usePhone() // chat-style: one slim top bar, no big title / segmented row
  // wide web: the scroll area reaches 32px past the centred column on each side, so card / bubble shadows fade out
  // instead of being cut in a hard line at the column edge (content stays aligned with the header and composer)
  const winW = useWindowDimensions().width
  const BLEED = Platform.OS === "web" && winW >= 840 ? 32 : 0
  const [viewMenu, setViewMenu] = useState(false)
  const [dateMenu, setDateMenu] = useState(false)
  const [chipsFit, setChipsFit] = useState(true) // wide web: false = the filter chips don't fit, the button shows a count
  const justSent = useRef(false)
  const pinUntil = useRef(0) // sessions view: keep the bottom pinned while the new row grows
  // only follow content growth while the reader is at the bottom: once they scroll up (e.g. to read an expanded
  // session), size changes must not yank the list back down
  const atBottom = useRef(true)
  useEffect(() => { atBottom.current = true }, [date, view, scope]) // eslint-disable-line react-hooks/exhaustive-deps

  // the draft survives closing the app
  useEffect(() => { prefs.get("draft").then((d) => d && setDraft(d)) }, [])
  useEffect(() => { if (!editing) prefs.set("draft", draft || null) }, [draft, editing])
  // the saved view; Tags used to be a Time | Tags switch inside Sessions ("sessionsMode"): migrate it once
  useEffect(() => {
    Promise.all([prefs.get("dayView"), prefs.get("sessionsMode")]).then(([v, mode]) => {
      if (mode != null) {
        prefs.set("sessionsMode", null)
        const next = initialDayView(null, v, mode)
        if (next !== v) prefs.set("dayView", next)
      }
      if (!params.view) setView(initialDayView(null, v, mode))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    prefs.get("tagFilter").then((v) => {
      try { const f = v ? JSON.parse(v) : []; if (Array.isArray(f)) setFilterRaw(f.filter((x) => typeof x === "string")) } catch {}
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const setFilter = (f: string[]) => { setFilterRaw(f); prefs.set("tagFilter", f.length ? JSON.stringify(f) : null) }

  // leaving the day / view / scope (or opening search) ends select mode; Esc cancels it on web
  useEffect(() => setSelected(null), [date, view, scope, search != null])
  useEffect(() => {
    if (Platform.OS !== "web" || !selected) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selected != null]) // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => sortNotes(live(s.notes)), [s.notes])
  const filtered = useMemo(() => filterNotes(all, filter), [all, filter]) // what List / Chat / week / month show
  const dayAll = useMemo(() => notesOnDay(all, date), [all, date])
  const dayNotes = useMemo(() => filterNotes(dayAll, filter), [dayAll, filter])
  // sessions keep their boundaries from all the day's notes; with a filter only matching notes ("5 of 11 notes")
  const daySessions = useMemo(() => filterSessions(toSessions(dayAll), filter), [dayAll, filter])
  const [open, setOpen] = useDaySessionOpen(daySessions, wantSession)
  const dayTags = useMemo(() => filterTagGroups(tagGroups(dayAll), filter), [dayAll, filter])
  const tagList = useMemo(() => tagCounts(all), [all])
  const recentTags = useMemo(() => [...tagList].sort((a, b) => b.last - a.last).map((t) => t.tag), [tagList])
  const topTags = tagList.map((t) => t.tag)

  const move = (n: number) => {
    setDir(n)
    setWantSession(null)
    setQuickFor(null)
    const step = scope === "day" ? n : scope === "week" ? n * 7 : 0
    let next = scope === "month" ? new Date(new Date(date).getFullYear(), new Date(date).getMonth() + n, 1).getTime() : startOfDay(addDays(date, step))
    if (scope === "month" && next > today) next = today
    if (next > today) return
    setDate(scope === "month" && new Date(next).getMonth() === new Date(today).getMonth() && new Date(next).getFullYear() === new Date(today).getFullYear() ? today : next)
  }
  const swipe = Gesture.Pan()
    .activeOffsetX([-30, 30])
    .failOffsetY([-14, 14])
    .onEnd((e) => {
      if (e.translationX < -60) runOnJS(move)(1)
      else if (e.translationX > 60) runOnJS(move)(-1)
    })

  // ---- writing ----
  const send = (extra: string[] = []) => {
    const body = withAutoTags(tidyDraft(draft), editing ? [] : extra)
    if (!draft.trim()) return
    if (editing) {
      const before = editing
      s.edit(editing.id, body)
      setEditing(null)
      setDraft("")
      prefs.get("draftBeforeEdit").then((d) => { setDraft(d ?? ""); prefs.set("draftBeforeEdit", null) })
      toast(t.noteEdited, () => s.restore(before))
      return
    }
    s.add(body)
    setDraft("")
    if (scope !== "day" || dayKey(date) !== dayKey(today)) {
      setScope("day")
      setDate(today)
    }
    if (view === "tags") { /* the note joins its tag card; no scrolling */ }
    else if (view === "sessions") pinUntil.current = Date.now() + 600
    else justSent.current = true // one smooth scroll when the new note lands (see onContentSizeChange)
  }
  const startEdit = (n: Note) => {
    setSheet(null)
    prefs.set("draftBeforeEdit", draft || null)
    setEditing(n)
    setDraft(n.body)
  }
  const cancelEdit = () => {
    setEditing(null)
    prefs.get("draftBeforeEdit").then((d) => { setDraft(d ?? ""); prefs.set("draftBeforeEdit", null) })
  }
  const del = (n: Note) => {
    setSheet(null)
    const undo = s.remove(n.id)
    toast(t.noteDeleted, undo)
  }
  const startSelect = (n: Note) => {
    setSheet(null)
    setQuickFor(null)
    Keyboard.dismiss()
    setSelected([n.id])
  }
  const delSelected = () => {
    if (!selected?.length) return
    const undo = s.removeMany(selected)
    toast(t.deletedN(selected.length), undo)
    setSelected(null)
  }
  const selSet = useMemo(() => (selected ? new Set(selected) : null), [selected])
  const toggleTag = (n: Note, tag: string) => {
    const has = parseTags(n.body).some((t) => t.toLowerCase() === tag.toLowerCase())
    s.edit(n.id, has ? removeTag(n.body, tag) : addTag(n.body, tag))
  }
  const h: RowHandlers = {
    onLongPress: (n) => { Keyboard.dismiss(); setSheet(n) }, // the sheet / select bar replace the composer: close the keyboard first
    onSwipe: (n) => setQuickFor((q) => (q === n.id ? null : n.id)),
    quickFor,
    quickTags: topTags,
    onQuickTag: (n, t) => { toggleTag(n, t); setQuickFor(null) },
    lastAdded: s.lastAdded,
    selected: selSet,
    onToggle: (n) => setSelected((x) => (x ? toggleGroup(x, [n.id]) : x)),
    onToggleSession: (ss) => setSelected((x) => (x ? toggleGroup(x, ss.notes.map((n) => n.id)) : x)),
    onStatus: (n) => s.setStatus(n.id, nextStatus(n.status)),
    onCheck: (n, line) => s.edit(n.id, toggleCheck(n.body, line)),
  }

  // ---- titles (wide web: the top row's date; phones: the bar title) ----
  let small = "", big = ""
  if (scope === "day") {
    small = dates.daySmall(lang, date, dayKey(date) === dayKey(today))
    big = dates.dayMonth(lang, date)
  } else if (scope === "week") {
    small = dayKey(date) === dayKey(today) ? t.thisWeek : t.week
    big = dates.range(lang, addDays(date, -6), date)
  } else {
    small = dates.year(lang, date)
    big = dates.month(lang, date)
  }
  const webSmall = scope === "day" ? dates.dayShort(lang, date, dayKey(date) === dayKey(today)) : small
  const empty = filter.length && dayAll.length ? t.filterEmpty : dayKey(date) === dayKey(today) ? t.emptyToday : t.emptyDay
  const orbs = ORBS[scope === "day" ? view : scope]

  const setDayView = (v: DayView) => { setView(v); prefs.set("dayView", v) }
  const isToday = dayKey(date) === dayKey(today)
  // phone top bar: centre = the day ("Today" / "Tue 15 Dec"), tap = week & month (what the calendar button did); in week /
  // month the range, tap = back to the day. Right: the view button (current view's icon) opens List / Sessions / Chat · Week / Month
  const barTitle = scope === "day" ? dates.dayBar(lang, date, isToday) : scope === "week" ? big : dates.monthYear(lang, date)
  const VIEW_ICON: Record<DayView, IconName> = { list: "list", sessions: "sessions", tags: "tag", chat: "chat" }
  const pickView = (k: string) => {
    Keyboard.dismiss() // switching view with the keyboard up crashed in Expo Go on iOS
    if (k === "week" || k === "month") { setScope(k); setDate((x) => (x > today ? today : x)); return }
    setScope("day")
    setDayView(k as DayView)
  }
  const filterBtn = <RoundButton icon="filter" dark={filter.length > 0} badge={!phone && !chipsFit ? filter.length : undefined} label={t.filterTags} onPress={() => (Keyboard.dismiss(), setFilterMenu(true))} />
  const searchBtn = <RoundButton icon={search == null ? "search" : "close"} label={search == null ? t.search : t.closeSearch} onPress={() => setSearch(search == null ? "" : null)} />
  const q = search?.trim().toLowerCase() ?? ""
  const results = q ? all.filter((n) => n.body.toLowerCase().includes(q) || plain(n.body).toLowerCase().includes(q)).reverse().slice(0, 60) : []

  return (
    <Screen orbs={orbs}>
      {phone ? (
        <Header title={barTitle} titleLabel={scope === "day" ? t.weekAndMonth : t.scopes.day}
          onTitle={search == null ? () => { setDir(0); setScope(scope === "day" ? "week" : "day") } : undefined}
          right={<>
            {search == null && <RoundButton icon={scope === "day" ? VIEW_ICON[view] : "zoom"} label={t.changeView} onPress={() => (Keyboard.dismiss(), setViewMenu(true))} />}
            {search == null && filterBtn}
            {searchBtn}
          </>} />
      ) : (
        <TopRow
          left={<DateButton big={big} small={webSmall} label={t.dateMenu} onPress={() => (Keyboard.dismiss(), setDateMenu(true))} />}
          centre={search == null ? (
            <Segmented large value={scope === "day" ? view : null} onChange={(k) => pickView(k)}
              items={DAY_VIEWS.map((k) => ({ key: k, label: t.views[k] }))} />
          ) : undefined}
          chips={search == null ? (room) => <FilterChips room={room} filter={filter} onClear={() => setFilter([])} onOpen={() => setFilterMenu(true)} onFit={setChipsFit} /> : undefined}
          right={<>
            <View style={{ flexDirection: "row", gap: 10, flexShrink: 0 }}>
              {search == null && <RoundButton icon="zoom" label={scope === "day" ? t.weekAndMonth : t.scopes.day}
                onPress={() => { setDir(0); if (scope === "day") { setScope("week"); setDate((x) => (x > today ? today : x)) } else setScope("day") }} />}
              {search == null && filterBtn}
              {searchBtn}
            </View>
          </>} />
      )}
      {!phone && (
        <Menu open={dateMenu} onClose={() => setDateMenu(false)} y={TOP_ROW_H - 6} extra={
          <View style={{ paddingHorizontal: 6 }}>
            <Pressable onPress={() => { setDateMenu(false); setDir(dayKey(date) === dayKey(today) ? 0 : 1); setDate(today) }} accessibilityRole="button"
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, height: 42, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text style={(lang === "zh" ? cjk : inter)(isToday && scope === "day" ? 600 : 400, 15, { color: C.text, flex: 1 })}>{t.today}</Text>
              <Text style={(lang === "zh" ? cjk : inter)(400, 12, { color: C.sub })}>{dates.dayMonth(lang, today)}</Text>
            </Pressable>
            <View style={{ paddingHorizontal: 9, paddingTop: 4, paddingBottom: 6 }}>
              <Segmented value={scope} onChange={(k) => { setDateMenu(false); setDir(0); setScope(k); if (k !== "day") setDate((x) => (x > today ? today : x)) }}
                items={(["day", "week", "month"] as const).map((k) => ({ key: k, label: t.scopes[k] }))} />
            </View>
          </View>
        } />
      )}
      <PickMenu open={viewMenu} onClose={() => setViewMenu(false)} onPick={pickView} groups={[
        DAY_VIEWS.map((k) => ({ key: k, label: t.views[k], icon: VIEW_ICON[k], on: scope === "day" && view === k })),
        (["week", "month"] as const).map((k) => ({ key: k, label: t.scopes[k], icon: "zoom" as const, on: scope === k })),
      ]} />

      {search == null && phone && <FilterStrip filter={filter} onClear={() => setFilter([])} onOpen={() => setFilterMenu(true)} />}
      <TagFilterMenu open={filterMenu} onClose={() => setFilterMenu(false)} tags={topTags} filter={filter}
        onToggle={(tg) => setFilter(toggleFilter(filter, tg))} onAll={() => setFilter([])} />
      {search != null ? (
        <SearchPanel q={search} setQ={setSearch} results={results} onPick={(n) => { setSearch(null); setScope("day"); setDate(startOfDay(n.created)); setView("list") }} />
      ) : (
        <>

          <GestureDetector gesture={swipe} touchAction="pan-y">
            <View style={{ flex: 1 }}>
              <ScrollView ref={scroll} {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1, marginHorizontal: -BLEED }} contentContainerStyle={{ paddingHorizontal: (phone ? 12 : 18) + BLEED, paddingTop: 12, paddingBottom: phone ? 10 : 24, flexGrow: 1 }}
                keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                scrollEventThrottle={32}
                onScroll={(e) => {
                  const { contentOffset: o, contentSize: c, layoutMeasurement: m } = e.nativeEvent
                  atBottom.current = o.y + m.height >= c.height - 48
                }}
                onContentSizeChange={() => {
                  if (scope !== "day" || dayKey(date) !== dayKey(today)) return
                  if (view === "tags") return // tag cards are not in time order: stay at the top
                  if (!atBottom.current && !justSent.current && Date.now() >= pinUntil.current) return
                  // after sending: one smooth scroll; otherwise (first load, day switch) jump straight to the newest
                  if (Date.now() < pinUntil.current) return scroll.current?.scrollToEnd({ animated: false })
                  scroll.current?.scrollToEnd({ animated: justSent.current })
                  justSent.current = false
                }}>
                <Animated.View key={`${scope}-${dayKey(date)}-${view}`} entering={dir > 0 ? FadeInRight.duration(260).easing(Easing.out(Easing.cubic)) : dir < 0 ? FadeInLeft.duration(260).easing(Easing.out(Easing.cubic)) : FadeIn.duration(160)}>
                  {/* switching view / day unmounts every row at once: skip their per-row exit fades (they are only meant
                      for deleting a note) — on iOS a mass of exit animations here crashed Expo Go */}
                  <LayoutAnimationConfig skipExiting>
                  {scope === "day" && view === "list" && <DayList notes={dayNotes} sessions={daySessions} h={h} empty={empty} />}
                  {scope === "day" && view === "tags" && <DayTags groups={dayTags} h={h} empty={empty} />}
                  {scope === "day" && view === "sessions" && <DaySessions sessions={daySessions} h={h} open={open} setOpen={setOpen} empty={empty} />}
                  {scope === "day" && view === "chat" && <DayChat sessions={daySessions} h={h} empty={empty} />}
                  {scope === "week" && (
                    <WeekView days={week(filtered, date)} today={today}
                      onDay={(day) => { setDir(0); setScope("day"); setDate(day); setView("list") }}
                      onDot={(day, ss) => { setDir(0); setScope("day"); setDate(day); setView("sessions"); setWantSession(ss.id) }} />
                  )}
                  {scope === "month" && <MonthView notes={filtered} month={date} today={today} onDay={(day) => { setDir(0); setScope("day"); setDate(day); setView("list") }} />}
                  </LayoutAnimationConfig>
                </Animated.View>
              </ScrollView>
            </View>
          </GestureDetector>
        </>
      )}

      {scope !== "month" && search == null && (selected ? (
        <Animated.View key="select" entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)}>
          <SelectBar count={selected.length} onCancel={() => setSelected(null)} onDelete={delSelected} />
        </Animated.View>
      ) : (
        <Animated.View key="compose" entering={FadeIn.duration(160)}>
          <Composer value={draft} onChange={setDraft} onSend={send} tags={recentTags} autoTags={filter} editing={!!editing} onCancelEdit={cancelEdit} />
        </Animated.View>
      ))}
      {(scope === "month" || search != null) && <View style={{ height: phone ? 10 : 30 }} />}

      <NoteSheet note={sheet} onClose={() => setSheet(null)} recent={recentTags}
        onStatus={(n, st) => { s.setStatus(n.id, st); setSheet((x) => (x ? withStatus(x, st, Date.now()) : x)) }}
        onEdit={startEdit} onDelete={del} onSelect={startSelect}
        onCopy={(n) => { Clipboard.setStringAsync(n.body); setSheet(null); toast(t.copied) }}
        onToggleTag={(n, t) => { toggleTag(n, t); setSheet((x) => (x ? { ...x, body: parseTags(x.body).some((y) => y.toLowerCase() === t.toLowerCase()) ? removeTag(x.body, t) : addTag(x.body, t) } : x)) }} />
    </Screen>
  )
}

function SearchPanel({ q, setQ, results, onPick }: { q: string; setQ: (s: string) => void; results: Note[]; onPick: (n: Note) => void }) {
  const { t, lang } = useT()
  return (
    <View style={{ flex: 1, paddingHorizontal: 18, marginTop: 12 }}>
      <Glass radius={24} style={{ height: 48, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Icon name="search" size={15} color={C.sub} />
        <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t.searchPlaceholder} placeholderTextColor={C.faint}
          style={[cjk(300, 15, { color: C.text }), { flex: 1, outlineStyle: "none" } as any]} />
      </Glass>
      <ScrollView style={{ flex: 1, marginTop: 14 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
        {q.trim() !== "" && (
          <Glass radius={26} style={{ paddingHorizontal: 20, paddingVertical: 6 }}>
            {results.length === 0 && <Text style={cjk(300, 14, { color: C.sub, paddingVertical: 14 })}>{t.nothingFound}</Text>}
            {results.map((n, i) => {
              return (
                <Pressable key={n.id} onPress={() => onPick(n)} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: "rgba(255,255,255,0.7)" }}>
                  <Text style={lang === "zh" ? [T.time, cjk(500, 11, { color: C.sub })] : T.time}>{dates.dayTime(lang, n.created)}</Text>
                  <Text numberOfLines={2} style={cjk(400, 14.5, { color: C.text, marginTop: 3, lineHeight: 21 })}>{plain(n.body)}</Text>
                </Pressable>
              )
            })}
          </Glass>
        )}
      </ScrollView>
    </View>
  )
}

/** select mode: replaces the composer. "3 selected" · Cancel · Delete */
function SelectBar({ count, onCancel, onDelete }: { count: number; onCancel: () => void; onDelete: () => void }) {
  const bottom = useSafeAreaInsets().bottom
  const compact = usePhone()
  const { t, font } = useT()
  const can = count > 0
  return (
    <View style={{ paddingHorizontal: compact ? 14 : 18, paddingBottom: compact ? bottom + 8 : Math.max(bottom, 10) + 16, paddingTop: compact ? 6 : 8 }}>
      <Glass radius={compact ? 24 : 29} style={{ height: compact ? 48 : 58, flexDirection: "row", alignItems: "center", paddingLeft: 22, paddingRight: 7 }}>
        <Text style={font(500, 14, { color: can ? C.text : C.sub, flex: 1 })}>{can ? t.selected(count) : t.selectThoughts}</Text>
        <Pressable onPress={onCancel} accessibilityLabel={t.cancelSelection} hitSlop={8} style={{ paddingHorizontal: 14, height: compact ? 38 : 44, justifyContent: "center" }}>
          <Text style={font(500, 14, { color: C.sub })}>{t.cancel}</Text>
        </Pressable>
        <Pressable onPress={() => can && onDelete()} accessibilityLabel={t.deleteN(count)} accessibilityState={{ disabled: !can }} hitSlop={6}
          style={({ pressed }) => ({ height: compact ? 38 : 44, paddingHorizontal: 20, borderRadius: compact ? 19 : 22, backgroundColor: C.ink, justifyContent: "center", opacity: can ? 1 : 0.3, transform: [{ scale: pressed && can ? 0.95 : 1 }] })}>
          <Text style={font(600, 14, { color: "#fff" })}>{t.delete}</Text>
        </Pressable>
      </Glass>
    </View>
  )
}

function NoteSheet({ note, onClose, recent, onEdit, onDelete, onSelect, onCopy, onToggleTag, onStatus }: {
  note: Note | null; onClose: () => void; recent: string[]; onStatus: (n: Note, s: Status | undefined) => void
  onEdit: (n: Note) => void; onSelect: (n: Note) => void; onDelete: (n: Note) => void; onCopy: (n: Note) => void; onToggleTag: (n: Note, t: string) => void
}) {
  const [newTag, setNewTag] = useState("")
  const { t: tr, lang, font } = useT()
  const colorOf = useTagColor()
  if (!note) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const has = parseTags(note.body).map((t) => t.toLowerCase())
  const shown = [...new Set([...parseTags(note.body), ...recent])].slice(0, 10)
  const lab = font(500, 10, { letterSpacing: lang === "zh" ? 0.6 : 1.6, color: C.sub, marginLeft: 6, marginBottom: 8, marginTop: 2, textTransform: "uppercase" })
  const addNew = () => {
    const t = newTag.trim().replace(/^#/, "").replace(/\s+/g, "")
    if (t) onToggleTag(note, t)
    setNewTag("")
  }
  return (
    <Sheet open onClose={onClose}>
      <SheetTitle>{dates.stamp(lang, note.created)}</SheetTitle>
      <Text numberOfLines={3} style={cjk(400, 14.5, { color: C.text, marginHorizontal: 6, marginBottom: 10, lineHeight: 21 })}>{plain(stripTrailingTags(note.body))}</Text>
      <Text style={lab}>{tr.statusLabel}</Text>
      <View style={{ flexDirection: "row", gap: 6, marginHorizontal: 2, marginBottom: 14 }}>
        {([undefined, ...STATUSES] as (Status | undefined)[]).map((st) => {
          const on = note.status === st
          return (
            <Pressable key={st ?? "none"} onPress={() => onStatus(note, st)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[{ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 14, backgroundColor: on ? C.ink : "rgba(28,31,36,0.05)" }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}>
              <Text style={font(500, 12, { color: on ? "#fff" : C.sub })}>{st ? tr.status[st] : tr.statusNone}</Text>
            </Pressable>
          )
        })}
      </View>
      <Text style={lab}>{tr.tagsLabel}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginHorizontal: 2, marginBottom: 8 }}>
        {shown.map((t) => {
          const on = has.includes(t.toLowerCase())
          const c = chipColors(colorOf(t), "light")
          return (
            <Pressable key={t} onPress={() => onToggleTag(note, t)} accessibilityState={{ selected: on }}
              style={[{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, backgroundColor: on ? C.ink : c.bg, ...(!on && c.shadow ? { boxShadow: c.shadow } : {}) }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}>
              <Text style={cjk(500, 12, { color: on ? "#fff" : c.fg })}>{on ? "✓ " : ""}{t}</Text>
            </Pressable>
          )
        })}
        <Glass radius={14} style={{ paddingHorizontal: 10, flexDirection: "row", alignItems: "center", height: 30, minWidth: 110 }}>
          <Text style={inter(500, 12, { color: C.sub })}>#</Text>
          <TextInput value={newTag} onChangeText={setNewTag} onSubmitEditing={addNew} placeholder={tr.newTag} placeholderTextColor={C.faint} returnKeyType="done"
            style={[cjk(400, 12, { color: C.text }), { width: 80, marginLeft: 2, outlineStyle: "none", paddingVertical: 0 } as any]} />
        </Glass>
      </View>
      <Divider />
      <SheetAction label={tr.edit} onPress={() => onEdit(note)} />
      <SheetAction label={tr.copy} onPress={() => onCopy(note)} />
      <SheetAction label={tr.select} onPress={() => onSelect(note)} />
      <SheetAction label={tr.delete} danger onPress={() => onDelete(note)} />
    </Sheet>
  )
}
