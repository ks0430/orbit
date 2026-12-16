/** Timeline: Day (List / Sessions / Tags / Chat), Week, Month. Swipe left / right for the next / previous day, week or month. */
import * as Clipboard from "expo-clipboard"
import { router, useLocalSearchParams } from "expo-router"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { Easing, FadeIn, FadeInLeft, FadeInRight, FadeOut, LayoutAnimationConfig, runOnJS } from "react-native-reanimated"
import { tidyDraft } from "../lib/compose"
import { excerpt, highlight } from "../lib/highlight"
import { DAY_VIEWS, initialDayView, type DayView } from "../lib/dayView"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { prefs } from "../lib/prefs"
import { plain, toggleCheck } from "../lib/rich"
import { useStore } from "../lib/store"
import {
  addDays, addTag, dayKey, filterNotes, filterSessions, filterTagGroups, live, monthRange, nextStatus, notesInRange, notesOnDay, parseDayKey, parseTags, removeTag, sessions as toSessions,
  sortNotes, startOfDay, stripTrailingTags, tagCounts, tagGroups, toggleFilter, toggleGroup, withAutoTags, week, withStatus, STATUSES, type Note, type Status,
} from "../lib/notes"
import { STATUS_PHASE } from "../lib/moon"
import { CARET } from "../lib/themes"
import { Backdrop } from "../ui/Backdrop"
import { ASIDE, useDims } from "../ui/compact"
import { Composer } from "../ui/Composer"
import { DayChat, DayList, DaySessions, DayTags, useDaySessionOpen, type RowHandlers } from "../ui/DayViews"
import { Bar, Hero, IconButton, Tabs, TitleButton, TopRow } from "../ui/Header"
import { Icon, Phase, type IconName } from "../ui/Icon"
import { Menu, PickMenu } from "../ui/Menu"
import { FilterChips, FilterStrip, TagFilterMenu } from "../ui/TagFilter"
import { tagText, tagTitle, useTagColor } from "../ui/tagColor"
import { COLUMN_MAX, Screen } from "../ui/Screen"
import { Divider, Row, Sheet, useSheetTone } from "../ui/Sheet"
import { useTheme } from "../ui/ThemeProvider"
import { useToast } from "../ui/Toast"
import { cjk, EDGE, inter, NO_RING, small } from "../ui/theme"
import { MonthView, WeekView } from "../ui/ZoomViews"
import { useSafeAreaInsets } from "react-native-safe-area-context"

type Scope = "day" | "week" | "month"

export default function Timeline() {
  const s = useStore()
  const toast = useToast()
  const { t, lang } = useT()
  const params = useLocalSearchParams<{ date?: string; view?: string; scope?: string; session?: string; from?: string }>()
  // opened from a Recap bar: the day is taken once, so reloading later starts at today again
  useEffect(() => { if (params.from) router.setParams({ date: undefined, view: undefined, from: undefined }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const today = startOfDay(Date.now())
  const [date, setDate] = useState(() => (params.date && parseDayKey(params.date)) || today)
  const [scope, setScope] = useState<Scope>((["day", "week", "month"].includes(params.scope ?? "") ? params.scope : "day") as Scope)
  const [view, setView] = useState<DayView>(() => initialDayView(params.view, null))
  const [dir, setDir] = useState(0)
  const [wantSession, setWantSession] = useState<string | null>(params.session ?? null)
  const [draft, setDraft] = useState("")
  const [editing, setEditing] = useState<Note | null>(null)
  const [sheet, setSheet] = useState<Note | null>(null)
  const [search, setSearch] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[] | null>(null) // select mode (bulk delete): null = off
  // the tag filter: global (every day / week / month view), notes with ANY of these tags; [] = off
  const [filter, setFilterRaw] = useState<string[]>([])
  const [filterMenu, setFilterMenu] = useState(false)
  const scroll = useRef<ScrollViewInstance>(null)
  const th = useTheme()
  const { w: winW, phone, short, aside, wideWeb } = useDims()
  // wide web: the scroll area reaches 32px past the centred column on each side, so nothing (a glass shadow, a bubble's
  // outline) is cut in a hard line at the column edge (content stays aligned with the header and composer)
  const BLEED = wideWeb ? 32 : 0
  const [viewMenu, setViewMenu] = useState(false)
  const [dateMenu, setDateMenu] = useState(false)
  const [chipsFit, setChipsFit] = useState(true) // wide web: false = the filter chips don't fit, the button shows a count
  const justSent = useRef(false)
  const pinUntil = useRef(0) // sessions view: keep the bottom pinned while the new row grows
  // only follow content growth while the reader is at the bottom: once they scroll up (e.g. to read an expanded
  // session), size changes must not yank the list back down
  const atBottom = useRef(true)
  const [titleGone, setTitleGone] = useState(false) // phones: the big date has scrolled away, the bar shows a short one
  // opening a day / view: today lands on the newest note, everything else (and Tags, not in time order) at the top. The
  // rows arrive and measure over the next frames, and the browser sends late scroll events for the old content, so the
  // landing is repeated on every size change for a moment, until the reader scrolls
  const landUntil = useRef(0)
  const toEnd = scope === "day" && dayKey(date) === dayKey(today) && view !== "tags"
  const land = () => (toEnd ? scroll.current?.scrollToEnd({ animated: false }) : scroll.current?.scrollTo({ y: 0, animated: false }))
  useLayoutEffect(() => {
    landUntil.current = Date.now() + 700
    atBottom.current = true
    if (!toEnd) setTitleGone(false)
    land()
    const raf = requestAnimationFrame(land)
    return () => cancelAnimationFrame(raf)
  }, [date, view, scope, search == null]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (Platform.OS !== "web") return
    const stop = () => { landUntil.current = 0 }
    const on = ["wheel", "touchmove", "keydown"] as const
    for (const e of on) window.addEventListener(e, stop, { passive: true, capture: true })
    return () => { for (const e of on) window.removeEventListener(e, stop, { capture: true }) }
  }, [])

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

  const move = (n: number) => {
    setDir(n)
    setWantSession(null)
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
    lastAdded: s.lastAdded,
    selected: selSet,
    onToggle: (n) => setSelected((x) => (x ? toggleGroup(x, [n.id]) : x)),
    onToggleSession: (ss) => setSelected((x) => (x ? toggleGroup(x, ss.notes.map((n) => n.id)) : x)),
    onStatus: (n) => s.setStatus(n.id, nextStatus(n.status)),
    onCheck: (n, line) => s.edit(n.id, toggleCheck(n.body, line)),
  }

  // ---- titles (phones: the big title block, later the bar; wide web: the top row) ----
  const isToday = dayKey(date) === dayKey(today)
  const inView = scope === "week" ? notesInRange(filtered, addDays(date, -6), addDays(date, 1)).length : scope === "month" ? notesInRange(filtered, ...monthRange(date)).length : 0
  let big = "", sub = "", webSmall = "", bar = ""
  if (scope === "day") {
    big = dates.dayMonth(lang, date)
    sub = view === "sessions" && daySessions.length ? `${t.nSessions(daySessions.length)} · ${t.nNotes(dayNotes.length)}` : view === "tags" && dayTags.some((g) => g.tag) ? t.tags(dayTags.filter((g) => g.tag).length) : dates.daySmall(lang, date, isToday)
    webSmall = dates.dayShort(lang, date, isToday)
    bar = dates.dayBar(lang, date, isToday)
  } else if (scope === "week") {
    const range = dates.range(lang, addDays(date, -6), date)
    big = isToday ? t.thisWeek : range
    sub = webSmall = isToday ? `${range} · ${t.nNotes(inView)}` : t.nNotes(inView)
    bar = big
  } else {
    big = dates.month(lang, date)
    sub = webSmall = `${dates.year(lang, date)} · ${t.nNotes(inView)}`
    bar = dates.monthYear(lang, date)
  }
  const empty = filter.length && dayAll.length ? t.filterEmpty : isToday ? t.emptyToday : t.emptyDay

  const setDayView = (v: DayView) => { setView(v); prefs.set("dayView", v) }
  // phones: the view button (the current view's icon) opens List / Sessions / Tags / Chat · Week / Month; the date (big,
  // or short in the bar) goes to the week and back
  const VIEW_ICON: Record<DayView, IconName> = { list: "list", sessions: "sessions", tags: "tag", chat: "chat" }
  const pickView = (k: string) => {
    Keyboard.dismiss() // switching view with the keyboard up crashed in Expo Go on iOS
    if (k === "week" || k === "month") { setScope(k); setDate((x) => (x > today ? today : x)); return }
    setScope("day")
    setDayView(k as DayView)
  }
  const zoom = () => { setDir(0); if (scope === "day") { setScope("week"); setDate((x) => (x > today ? today : x)) } else setScope("day") }
  const filterBtn = <IconButton icon="filter" on={filter.length > 0} badge={!phone && !chipsFit ? filter.length : undefined} label={t.filterTags} onPress={() => (Keyboard.dismiss(), setFilterMenu(true))} />
  const searchBtn = <IconButton icon="search" label={t.search} onPress={() => setSearch("")} />
  const q = search?.trim().toLowerCase() ?? ""
  const results = q ? all.filter((n) => n.body.toLowerCase().includes(q) || plain(n.body).toLowerCase().includes(q)).reverse().slice(0, 60) : []

  /** the menu's Timeline part: back to today, and Day / Week / Month */
  const menuExtra = (close: () => void) => {
    const atToday = isToday && scope === "day"
    return (
      <View>
        {(!phone || !atToday) && (
          <Row compact={!phone} label={t.today} on={atToday} right={dates.dayMonth(lang, today)} onPress={() => { close(); setDir(isToday ? 0 : 1); setScope("day"); setDate(today) }} />
        )}
        <View style={{ paddingVertical: phone ? 6 : 7 }}>
          <Tabs value={scope} size={phone ? 15 : 14} onChange={(k) => { close(); setDir(0); setScope(k); if (k !== "day") setDate((x) => (x > today ? today : x)) }}
            items={(["day", "week", "month"] as const).map((k) => ({ key: k, label: t.scopes[k] }))} />
        </View>
      </View>
    )
  }
  const selecting = selected ? (
    <Text style={(lang === "zh" ? cjk : inter)(600, phone ? 16 : 20, { color: th.ink })}>{selected.length ? t.selected(selected.length) : t.selectThoughts}</Text>
  ) : undefined
  const cancelBtn = (
    <Pressable onPress={() => setSelected(null)} accessibilityRole="button" accessibilityLabel={t.cancelSelection} hitSlop={12} style={({ pressed }) => [{ paddingRight: 8.5, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={cjk(400, 14, { color: th.sub })}>{t.cancel}</Text>
    </Pressable>
  )

  // ---- layout ----
  const chat = scope === "day" && view === "chat"
  const colW = Math.min(winW, COLUMN_MAX) - 2 * EDGE
  // wide: long lines never run under the element (its own column on the right); Chat's bubbles keep to the right themselves
  const textW = phone || chat ? undefined : aside && th.element ? colW - ASIDE : Math.min(colW, 720)
  const [area, setArea] = useState(0)
  const [chatH, setChatH] = useState(0)
  const crowded = phone && chat && area > 0 && chatH > area - (short ? 84 : 92)

  if (search != null) return (
    <Screen>
      <SearchPanel q={search} setQ={setSearch} results={results} onClose={() => setSearch(null)} textW={textW ?? (aside && th.element ? colW - ASIDE : phone ? undefined : 720)}
        onPick={(n) => { setSearch(null); setScope("day"); setDate(startOfDay(n.created)); setView("list") }} />
    </Screen>
  )

  return (
    <Screen>
      {phone ? (
        <Bar plain={selecting} title={selected ? "" : chat || titleGone ? bar : ""} titleLabel={scope === "day" ? t.weekAndMonth : t.scopes.day} onTitle={zoom} menuExtra={menuExtra}
          right={selected ? cancelBtn : <>
            <IconButton icon={scope === "day" ? VIEW_ICON[view] : "calendar"} label={t.changeView} onPress={() => (Keyboard.dismiss(), setViewMenu(true))} />
            {filterBtn}
            {searchBtn}
          </>} />
      ) : (
        <TopRow
          left={selecting ?? <TitleButton big={big} small={webSmall} label={t.dateMenu} onPress={() => (Keyboard.dismiss(), setDateMenu(true))} />}
          centre={selected ? undefined : <Tabs value={scope === "day" ? view : null} onChange={pickView} size={14} gap={28} items={DAY_VIEWS.map((k) => ({ key: k, label: t.views[k] }))} />}
          chips={selected ? undefined : (room) => <FilterChips room={room} filter={filter} onClear={() => setFilter([])} onOpen={() => setFilterMenu(true)} onFit={setChipsFit} />}
          right={selected ? cancelBtn : <>
            <IconButton icon="calendar" label={scope === "day" ? t.weekAndMonth : t.scopes.day} onPress={zoom} />
            {filterBtn}
            {searchBtn}
          </>} />
      )}
      {!phone && <Menu open={dateMenu} onClose={() => setDateMenu(false)} extra={menuExtra(() => setDateMenu(false))} />}
      <PickMenu open={viewMenu} onClose={() => setViewMenu(false)} onPick={pickView} groups={[
        DAY_VIEWS.map((k) => ({ key: k, label: t.views[k], icon: VIEW_ICON[k], on: scope === "day" && view === k })),
        (["week", "month"] as const).map((k) => ({ key: k, label: t.scopes[k], icon: "calendar" as const, on: scope === k })),
      ]} />
      {phone && !selected && <FilterStrip filter={filter} onClear={() => setFilter([])} onOpen={() => setFilterMenu(true)} />}
      <TagFilterMenu open={filterMenu} onClose={() => setFilterMenu(false)} tags={tagList} total={all.length} filter={filter}
        onToggle={(tg) => setFilter(toggleFilter(filter, tg))} onAll={() => setFilter([])} />

      <GestureDetector gesture={swipe} touchAction="pan-y">
        <View style={{ flex: 1 }} onLayout={(e) => {
          setArea(e.nativeEvent.layout.height)
          // the composer grew (a longer draft, the Aa row) or the keyboard came up: the newest note stays in sight
          if (toEnd && atBottom.current) requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: false }))
        }}>
          {phone ? chat && dayNotes.length > 0 && <Backdrop place="chat" crowded={crowded} /> : aside && <Backdrop place={chat ? "chat" : "aside"} />}
          <ScrollView ref={scroll} {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1, marginHorizontal: -BLEED }}
            contentContainerStyle={{ paddingHorizontal: (chat && phone ? 20 : EDGE) + BLEED, paddingTop: phone ? (chat ? 12 : 0) : 14, paddingBottom: phone ? 14 : 24, flexGrow: 1 }}
            keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
            scrollEventThrottle={32}
            onScrollBeginDrag={() => { landUntil.current = 0 }}
            onScroll={(e) => {
              const { contentOffset: o, contentSize: c, layoutMeasurement: m } = e.nativeEvent
              if (Date.now() >= landUntil.current) atBottom.current = o.y + m.height >= c.height - 48
              setTitleGone(o.y > (short ? 44 : 64))
            }}
            onContentSizeChange={() => {
              if (Date.now() < landUntil.current && !justSent.current) return land()
              if (!toEnd) return
              if (!atBottom.current && !justSent.current && Date.now() >= pinUntil.current) return
              // after sending: one smooth scroll; a session growing: stay pinned
              if (Date.now() < pinUntil.current) return scroll.current?.scrollToEnd({ animated: false })
              scroll.current?.scrollToEnd({ animated: justSent.current })
              justSent.current = false
            }}>
            {phone && !chat && <Hero title={big} sub={sub} onPress={zoom} pressLabel={scope === "day" ? t.weekAndMonth : t.scopes.day} element={scope !== "month"} k={scope === "week" ? 0.89 : 1}
              h={scope === "month" ? (short ? 96 : 138) : scope === "week" && !short ? 162 : undefined} />}
            <Animated.View key={`${scope}-${dayKey(date)}-${view}`} style={textW ? { maxWidth: textW } : null} onLayout={(e) => chat && setChatH(e.nativeEvent.layout.height)}
              entering={dir > 0 ? FadeInRight.duration(260).easing(Easing.out(Easing.cubic)) : dir < 0 ? FadeInLeft.duration(260).easing(Easing.out(Easing.cubic)) : FadeIn.duration(160)}>
              {/* switching view / day unmounts every row at once: skip their per-row exit fades (they are only meant
                  for deleting a note) — on iOS a mass of exit animations here crashed Expo Go */}
              <LayoutAnimationConfig skipExiting>
              {scope === "day" && view === "list" && <DayList notes={dayNotes} h={h} empty={empty} />}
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

      {selected ? (
        <Animated.View key="select" entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)}>
          <DeleteBar count={selected.length} onDelete={delSelected} />
        </Animated.View>
      ) : scope === "day" ? (
        <Animated.View key="compose" entering={FadeIn.duration(160)}>
          <Composer value={draft} onChange={setDraft} onSend={send} tags={recentTags} autoTags={filter} editing={!!editing} onCancelEdit={cancelEdit} />
        </Animated.View>
      ) : null}

      <NoteSheet note={sheet} onClose={() => setSheet(null)} recent={recentTags}
        onStatus={(n, st) => { s.setStatus(n.id, st); setSheet((x) => (x ? withStatus(x, st, Date.now()) : x)) }}
        onEdit={startEdit} onDelete={del} onSelect={startSelect}
        onCopy={(n) => { Clipboard.setStringAsync(n.body); setSheet(null); toast(t.copied) }}
        onToggleTag={(n, t) => { toggleTag(n, t); setSheet((x) => (x ? { ...x, body: parseTags(x.body).some((y) => y.toLowerCase() === t.toLowerCase()) ? removeTag(x.body, t) : addTag(x.body, t) } : x)) }} />
    </Screen>
  )
}

/** search takes the whole page: the words on a line at the top, then the results with only the match in ink */
function SearchPanel({ q, setQ, results, onPick, onClose, textW }: { q: string; setQ: (s: string) => void; results: Note[]; onPick: (n: Note) => void; onClose: () => void; textW?: number }) {
  const { t, lang } = useT()
  const th = useTheme()
  const { phone, aside } = useDims()
  const top = useSafeAreaInsets().top
  const [area, setArea] = useState(0)
  const [used, setUsed] = useState(0)
  const on = q.trim() !== ""
  useEffect(() => {
    if (Platform.OS !== "web") return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.isComposing && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <View style={{ paddingTop: top + (phone ? 4 : 16), paddingHorizontal: EDGE }}>
        <View style={{ height: 46, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1.5, borderBottomColor: th.ink }}>
          <Icon name="search" />
          <TextInput autoFocus value={q} onChangeText={setQ} placeholder={t.searchPlaceholder} placeholderTextColor={th.sub} selectionColor={Platform.OS === "web" ? undefined : CARET} returnKeyType="search" autoCorrect={false}
            style={[cjk(400, 18, { color: th.ink }), { flex: 1, minWidth: 0, height: 44, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t.closeSearch} hitSlop={8} style={({ pressed }) => [{ width: 36, height: 44, marginRight: -9, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Icon name="close" size={17} color={th.sub} />
          </Pressable>
        </View>
      </View>
      <View style={{ flex: 1 }} onLayout={(e) => setArea(e.nativeEvent.layout.height)}>
        {/* on phones only while the results leave room for it: grey words on a black planet would not read */}
        {phone ? <Backdrop place="corner" shown={area > 300 && used < area - 170} /> : aside && <Backdrop place="aside" />}
        <ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: EDGE, paddingBottom: 30 }}>
          <View onLayout={(e) => setUsed(e.nativeEvent.layout.height)} style={[{ paddingTop: 30 }, textW ? { maxWidth: textW } : null]}>
            {on && <Text style={small(th.sub, { marginBottom: 12 })}>{results.length ? t.nNotes(results.length) : t.nothingFound}</Text>}
            {on && results.map((n) => (
              <Pressable key={n.id} onPress={() => onPick(n)} accessibilityRole="button" style={({ pressed }) => [{ paddingVertical: 12, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Text style={[small(th.sub), lang === "zh" && cjk(400, 12)]}>{dates.dayTime(lang, n.created)}</Text>
                <Text numberOfLines={2} style={cjk(400, 15.5, { color: th.sub, marginTop: 5, lineHeight: 23.25 })}>
                  {highlight(excerpt(plain(n.body), q), q).map((x, i) => (x.hit ? <Text key={i} style={cjk(600, 15.5, { color: th.ink })}>{x.text}</Text> : x.text))}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>
    </>
  )
}

/** select mode: one big button in place of the composer (Cancel is at the top) */
function DeleteBar({ count, onDelete }: { count: number; onDelete: () => void }) {
  const bottom = useSafeAreaInsets().bottom
  const { phone, short } = useDims()
  const { t } = useT()
  const { inverse: inv } = useTheme()
  const can = count > 0
  return (
    <View style={{ paddingHorizontal: EDGE, paddingTop: 10, paddingBottom: Math.max(bottom, short ? 14 : 26) }}>
      <Pressable onPress={() => can && onDelete()} accessibilityRole="button" accessibilityLabel={t.deleteN(count)} accessibilityState={{ disabled: !can }}
        style={({ pressed }) => [{ height: 52, borderRadius: 26, backgroundColor: inv.bg, alignItems: "center", justifyContent: "center", opacity: can ? (pressed ? 0.8 : 1) : 0.3, width: phone ? "100%" : 320, alignSelf: "center" }, NO_RING]}>
        <Text style={cjk(500, 15.5, { color: inv.ink })}>{can ? t.deleteN(count) : t.delete}</Text>
      </Pressable>
    </View>
  )
}

/** long press a note: its words, tags, status as moon phases, and what to do with it */
function NoteSheet({ note, onClose, recent, onEdit, onDelete, onSelect, onCopy, onToggleTag, onStatus }: {
  note: Note | null; onClose: () => void; recent: string[]; onStatus: (n: Note, s: Status | undefined) => void
  onEdit: (n: Note) => void; onSelect: (n: Note) => void; onDelete: (n: Note) => void; onCopy: (n: Note) => void; onToggleTag: (n: Note, t: string) => void
}) {
  const [newTag, setNewTag] = useState<string | null>(null)
  const { t: tr, lang, font } = useT()
  const tone = useSheetTone()
  const { phone } = useDims()
  const colorOf = useTagColor()
  const added = useRef(false) // Enter also blurs the field: add the tag only once
  useEffect(() => setNewTag(null), [note?.id])
  if (!note) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const has = parseTags(note.body).map((t) => t.toLowerCase())
  const shown = [...new Map([...parseTags(note.body), ...recent].map((x) => [x.toLowerCase(), x])).values()].slice(0, 8)
  const addNew = () => {
    if (added.current) return
    added.current = true
    const t = (newTag ?? "").trim().replace(/^#/, "").replace(/\s+/g, "")
    if (t && !has.includes(t.toLowerCase())) onToggleTag(note, t)
    setNewTag(null)
  }
  const text = plain(stripTrailingTags(note.body))
  return (
    <Sheet open onClose={onClose}>
      <Text style={[small(tone.sub, { marginBottom: 6 }), lang === "zh" && cjk(400, 12)]}>{dates.stamp(lang, note.created)}</Text>
      {text !== "" && <Text numberOfLines={3} style={cjk(400, 17, { color: tone.ink, lineHeight: 25 })}>{text}</Text>}
      <View accessibilityLabel={tr.tagsLabel} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16, rowGap: 10, marginTop: 14, marginBottom: 2 }}>
        {shown.map((t) => {
          const on = has.includes(t.toLowerCase()), c = colorOf(t)
          return (
            <Pressable key={t} onPress={() => onToggleTag(note, t)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={t} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} style={({ pressed }) => [{ opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text style={cjk(on ? 600 : 400, 14.5, { color: on ? tagTitle(c, tone) : tagText(c, tone), lineHeight: 20 })}>#{t}</Text>
            </Pressable>
          )
        })}
        {newTag == null ? (
          <Pressable onPress={() => { added.current = false; setNewTag("") }} accessibilityRole="button" hitSlop={6} style={NO_RING}><Text style={cjk(400, 14.5, { color: tone.sub, lineHeight: 20 })}>+ {tr.newTag}</Text></Pressable>
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1.5, borderBottomColor: tone.ink, marginBottom: -1.5 }}>
            <Text style={cjk(400, 14.5, { color: tone.sub, lineHeight: 20 })}>#</Text>
            <TextInput autoFocus value={newTag} onChangeText={setNewTag} onSubmitEditing={addNew} onBlur={addNew} returnKeyType="done" autoCapitalize="none" accessibilityLabel={tr.newTag} selectionColor={Platform.OS === "web" ? undefined : CARET}
              style={[cjk(400, 14.5, { color: tone.ink }), { width: 90, height: 20, marginLeft: 1, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
          </View>
        )}
      </View>
      <Divider gap={13} />
      <View accessibilityRole="radiogroup" accessibilityLabel={tr.statusLabel} style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8, paddingVertical: 5 }}>
        {STATUSES.map((st) => {
          const on = note.status === st
          return (
            // tapping the chosen one again takes the status off
            <Pressable key={st} onPress={() => onStatus(note, on ? undefined : st)} accessibilityRole="radio" accessibilityState={{ checked: on }} hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 8, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Phase r={8} f={STATUS_PHASE[st]} color={on ? tone.ink : tone.sub} ring={on ? tone.ink : tone.ring} />
              <Text style={font(on ? 600 : 400, 14, { color: on ? tone.ink : tone.sub })}>{tr.status[st]}</Text>
            </Pressable>
          )
        })}
      </View>
      <Divider gap={13} />
      <Row compact={!phone} label={tr.edit} onPress={() => onEdit(note)} />
      <Row compact={!phone} label={tr.copy} onPress={() => onCopy(note)} />
      <Row compact={!phone} label={tr.select} onPress={() => onSelect(note)} />
      <Row compact={!phone} label={tr.delete} danger onPress={() => onDelete(note)} />
    </Sheet>
  )
}
