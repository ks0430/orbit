/** Timeline: one top bar on every span: the title (opens the menu), the date with ‹ › (a day, a week or a month back or
 *  forward, also ahead of today; the date opens a calendar), Day · Week · Month · All, and undo, filter, search. Day has
 *  four layouts (List / Sessions / Tags / Chat) behind one button; Week and Month show the notes of their days
 *  (ui/CalendarViews) and lead to a day. Month scrolls on from month to month by itself: the bar names the month in
 *  sight, ‹ › scroll a month. All (ui/AllView) has no date: what is coming up, important, open, and every month.
 *  A day to come holds what is planned: what is written there stands on that day (lib/plan). Away from today, "Today"
 *  in the bar leads back with one tap.
 *  Phones (ui/Header NavBar, ui/Drawer): one row, ☰ · the title with a small grey line (the date or year, the view, the
 *  filter in short, ‹ ›) · filter, search, today. The spans, Day's layouts, the views, Board, Recap and Settings are in
 *  the side menu; Month is the months one under the other in a list that scrolls (ui/MonthGrid).
 *  Web: what the page shows is in its address, and Back and Forward step through it (lib/usePageUrl, EV0-141).
 *  In Day a swipe belongs to the note under it (ui/NoteRow); in Week and Month it changes the date (not in the phones'
 *  Month: it scrolls up and down, a swipe to the side would fight it). */
import * as Clipboard from "expo-clipboard"
import { router, useLocalSearchParams } from "expo-router"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react"
import { AccessibilityInfo, AppState, Keyboard, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance, type ViewInstance } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig, runOnJS } from "react-native-reanimated"
import { dateless, isSpan, SPANS, monthStart, notesByDay, sameSpan, spanKey, weekDays, type Span } from "../lib/calendar"
import { tidyDraft } from "../lib/compose"
import { excerpt, highlight } from "../lib/highlight"
import { ALL_VIEWS, DAY_VIEWS, initialAllView, initialDayView, type AllLayout, type DayView } from "../lib/dayView"
import { dates } from "../lib/i18n"
import { Reworded, useT } from "../lib/lang"
import { ghostRange, ghosts as toGhosts, upTo } from "../lib/plan"
import { prefs } from "../lib/prefs"
import { plain, toggleCheck } from "../lib/rich"
import { useStore } from "../lib/store"
import { useViews } from "../lib/viewState"
import { applyFilter, filterSessionsBy, filterTagGroupsBy, IMPORTANT, isEmpty, matches, NO_FILTER, pieces, sameFilter } from "../lib/views"
import {
  dayKey, live, nextStatus, notesOnDay, parseDayKey, sessions as toSessions,
  shownAt, sortNotes, startOfDay, stepDate, tagCounts, tagGroups, toggleGroup, tracesOnDay, withAutoTags, type Note, type Status,
} from "../lib/notes"
import { CARET, type Tone } from "../lib/themes"
import { asSheet, staysPut, stripTop, type Place } from "../lib/tray"
import { useAddToNote, useAttachments } from "../ui/Attach"
import { useTrayOpen } from "../lib/trayPref"
import { useAlertOpen } from "../ui/Alerts"
import { AllList, type AllListHandle } from "../ui/AllList"
import { AllView } from "../ui/AllView"
import { FilesView, type FilesHandle } from "../ui/FilesView"
import { Enter, GLIDE, pageFrom } from "../ui/Enter"
import { Backdrop } from "../ui/Backdrop"
import { Calendar } from "../ui/Calendar"
import { DayMarksRow, MonthView, WeekView, type MonthHandle } from "../ui/CalendarViews"
import { MarkSheet, type MarkAt } from "../ui/MarkSheet"
import { ASIDE, useDims } from "../ui/compact"
import { useArcWidth } from "../ui/NoteArc"
import { Composer } from "../ui/Composer"
import { bubbleMax, DayChat, DayList, DaySessions, DayTags, useDaySessionOpen, type RowHandlers } from "../ui/DayViews"
import type { Steps } from "../ui/Arrows"
import { ClassicChat, ClassicList, ClassicSessions, ClassicTags } from "../ui/ClassicViews"
import { DateNav, IconButton, NavBar, SpanSwitch, TitleButton, TodayButton, TodayIcon, TopRow, useNavH } from "../ui/Header"
import { Drawer } from "../ui/Drawer"
import { MonthGrid } from "../ui/MonthGrid"
import { Icon, type IconName } from "../ui/Icon"
import { Menu, PickMenu } from "../ui/Menu"
import { Panel } from "../ui/Glass"
import { FilterChips, FilterStrip } from "../ui/TagFilter"
import { useWords } from "../ui/ViewSheets"
import { rememberCopy, unmark } from "../lib/rawHash"
import { NoteSheet } from "../ui/NoteSheet"
import { PlanSheet } from "../ui/PlanSheet"
import { tip, TRAY_GAP, TRAY_H, TRAY_MS, TrayStrip } from "../ui/NoteTray"
import { TextPage } from "../ui/TextPage"
import { COLUMN_MAX, columnLeft, Screen } from "../ui/Screen"
import { Drop, Popover } from "../ui/Sheet"
import { useOnBox, useTheme } from "../ui/ThemeProvider"
import { useToast } from "../ui/Toast"
import { cjk, EDGE, inter, NO_RING, small } from "../ui/theme"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { KEYBOARD } from "../lib/keyboard"
import { keepPlace, keptPlace } from "../lib/scrollKeep"
import type { UrlPage } from "../lib/pageUrl"
import { pageAtOpen, usePageUrl } from "../lib/usePageUrl"
import { useBackCloses } from "../lib/webHistory"

const web = Platform.OS === "web"
/** web: the scrolling element itself (its position is exact, events come late) */
const node = (s: ScrollViewInstance | null) => (web ? (((s as any)?.getScrollableNode?.() ?? null) as HTMLElement | null) : null)

/** where the notes page was when another page opened (Recap, Board, ...): it comes back there */
let left: { scope: Span; date: number } | null = null
/** the last saved view's move to its span that was made (lib/viewState `jump.n`) */
let jumped = 0

export default function Timeline() {
  const s = useStore()
  const toast = useToast()
  const { t, lang } = useT()
  const params = useLocalSearchParams<{ date?: string; view?: string; scope?: string; session?: string; from?: string }>()
  // opened from a Recap bar: the day is taken once, so reloading later starts at today again
  // (web: the address says what is on the page, lib/usePageUrl)
  useEffect(() => { if (!web && params.from) router.setParams({ date: undefined, view: undefined, from: undefined }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const today = startOfDay(Date.now())
  // web: the page the address asks for (a bare one: null, it opens as it was left)
  const [asked] = useState(() => pageAtOpen(params, today))
  // back from Recap, Board or Appearance: the page opens on the span and day it was left on (kept while the app is open)
  const [date, setDate] = useState(() => asked ? asked.date ?? left?.date ?? today : (params.date && parseDayKey(params.date)) || (left && !params.scope ? left.date : today))
  // the saved view in use and the filter (tags, status, important; each span its own with no view, lib/viewState)
  const vs = useViews()
  // a saved view opens in the span it was left in from the first frame (web: the views are read at once)
  const [scope, setScope] = useState<Span>(() => asked ? asked.scope : isSpan(params.scope) ? params.scope : params.date ? "day" : (vs.ready && vs.current && !left ? vs.spanNow() : undefined) ?? left?.scope ?? "day")
  const [view, setView] = useState<DayView>(() => initialDayView(asked ? asked.view : params.view, prefs.peek("dayView"), prefs.peek("sessionsMode")))
  // All's layout (EV0-116): Coming up or List, kept on the device as Day's is
  const [allView, setAllViewNow] = useState<AllLayout>(() => asked?.allView ?? initialAllView(prefs.peek("allView")))
  // how the next page of content comes in: ±1 = a day / week stepped (a longer glide), ±2 = another span or page of the
  // title row (Notes · Board · Recap) to the right / left, 0 = a fade where it stands (a day opened from Week, a search hit)
  const [came] = useState(() => (web ? pageFrom("timeline") : 0)) // web: from Board (1) or Recap: the side it came from
  const [dir, setDir] = useState(came * 2)
  const [wantSession, setWantSession] = useState<string | null>(params.session ?? null)
  // a note picked in Week or Month: its day opens with that note in sight (`landAt` while the day is landing)
  const wantNote = useRef<string | null>(null), landAt = useRef<string | null>(null)
  // that note is tinted for a moment when its day opens (ui/NoteRow: Flash); apps: its row, to scroll it into sight
  const [flash, setFlash] = useState<{ id: string; at: number } | null>(null)
  const flashRow = useRef<ViewInstance | null>(null)
  const [visit, setVisit] = useState(0) // web: a page stepped back to: drawn anew, it lands where it was
  const [seek, setSeek] = useState(0) // a note asked for: the page lands again (also when its day is the one on the page)
  useEffect(() => { if (!flash) return; const k = setTimeout(() => setFlash(null), 2600); return () => clearTimeout(k) }, [flash])
  /** the note `id` is to be found on the day that opens next: in sight, and tinted */
  const findNote = (id: string | null) => {
    wantNote.current = id
    flashRow.current = null
    setFlash(id ? { id, at: Date.now() } : null)
    if (id) setSeek((k) => k + 1)
  }
  // the words in the writing box: not the page's state, so a letter typed draws the writing box only (EV0-111)
  const draft = useDraft()
  const [editing, setEditing] = useState<Note | null>(null)
  const att = useAttachments() // the files chosen for the note being written (or edited)
  const addTo = useAddToNote() // "Add file" on a note that is there already
  // the note whose options are open (wide screens: a popup above the writing box, or right above the note it would cover
  // there; phones and the apps: a sheet from the bottom), and the place (lib/tray) where the note is drawn
  const [picked, setPicked] = useState<{ place: Place; id: string } | null>(null)
  const [popTop, setPopTop] = useState<number | null>(null)
  const [textOf, setTextOf] = useState<Note | null>(null) // "Select text": this note's words on a page of their own
  const [planning, setPlanning] = useState<string | null>(null) // "Date & repeat": the note whose sheet is open
  const [markAt, setMarkAt] = useState<MarkAt | null>(null) // a day's marks sheet (lib/marks): the day, and the mark to change
  const tray = picked?.place.key ?? null
  const press = useTrayOpen() === "press" // they open with a long press on an empty part of the note, not a swipe left
  const [search, setSearch] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[] | null>(null) // select mode (bulk delete): null = off
  // each span has its own filter of the moment (EV0-112): the one for the span drawn, from its first frame
  const filter = vs.filterAt(scope)
  const atSpan = vs.atSpan
  useEffect(() => atSpan(scope), [scope, atSpan])
  const words = useWords()
  const viewName = vs.current?.name ?? null
  const scroll = useRef<ScrollViewInstance>(null)
  const at = useRef({ y: 0, h: 0, all: 0 }) // the list's scroll position, height and content height
  const th = useTheme()
  const { w: winW, phone, short, aside, wideWeb } = useDims()
  const sheet = asSheet(phone, Platform.OS) // a note's options: a sheet from the bottom, not the strip over the notes
  const top = useSafeAreaInsets().top
  // wide web: the scroll area reaches 32px past the centred column on each side, so nothing (a glass shadow, a bubble's
  // outline) is cut in a hard line at the column edge (content stays aligned with the header and composer)
  const BLEED = wideWeb ? 32 : 0
  const classic = !!th.classic
  const [viewMenu, setViewMenu] = useState(false)
  const [dateMenu, setDateMenu] = useState(false)
  const [menu, setMenu] = useState(false) // wide: the title's menu
  const [side, setSide] = useState(false) // phones: the side menu (☰)
  const [settings, setSettings] = useState(false) // phones: the side menu's Settings (the settings part of the menu)
  const navH = useNavH()
  const [dateX, setDateX] = useState(0) // wide: where the date stands in the top row (the calendar opens under it)
  // Month scrolls from month to month: the one in sight (its first day; the bar names it), and the hands to scroll it by
  const [monthAt, setMonthAt] = useState(() => monthStart(date))
  const monthCtl = useRef<MonthHandle>(null)
  const filesCtl = useRef<FilesHandle>(null) // Files: 40 more as the page nears its end
  const listCtl = useRef<AllListHandle>(null) // All · List: the same
  const [chipsFit, setChipsFit] = useState(true) // wide web: false = the filter chips don't fit, the button shows a count
  const justSent = useRef(false)
  const pinUntil = useRef(0) // sessions view: keep the bottom pinned while the new row grows
  // only follow content growth while the reader is at the bottom: once they scroll up (e.g. to read an expanded
  // session), size changes must not yank the list back down
  const atBottom = useRef(true)
  // opening a day / view: today lands on the newest note, everything else (and Tags, not in time order) at the top. The
  // rows arrive and measure over the next frames, and the browser sends late scroll events for the old content, so the
  // landing is repeated on every size change for a moment, until the reader scrolls
  const landUntil = useRef(0)
  const toEnd = scope === "day" && dayKey(date) === dayKey(today) && view !== "tags"
  const shown = spanKey(scope, date) // the day or week on the page; Month is one page for all its months
  const land = () => {
    // web: a note picked in Week or Month stands a third of the way down (its row is known by data-note)
    const sc = node(scroll.current), el = sc && landAt.current ? sc.querySelector<HTMLElement>(`[data-note="${landAt.current.replace(/["\\]/g, "")}"]`) : null
    if (sc && el) {
      const r = el.getBoundingClientRect(), box = sc.getBoundingClientRect()
      sc.scrollTop += r.top - box.top - Math.max(16, Math.min(140, (box.height - r.height) / 3))
      atBottom.current = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 48
      return
    }
    // apps: the same, measured on the screen (the row tells where it is once it is drawn)
    const row = flashRow.current, box = area.current
    if (!web && landAt.current && row && box) {
      row.measureInWindow((_x, y, _w, rh) => box.measureInWindow((_bx, by, _bw, bh) => {
        const to = Math.max(0, at.current.y + y - by - padTop - Math.max(16, Math.min(140, (bh - padTop - rh) / 3)))
        scroll.current?.scrollTo({ y: to, animated: false })
        atBottom.current = false
      }))
      return
    }
    // back on a page it was left on (EV0-119): where it was
    if (restoreTo.current != null) return scroll.current?.scrollTo({ y: restoreTo.current, animated: false })
    if (toEnd) scroll.current?.scrollToEnd({ animated: false })
    else scroll.current?.scrollTo({ y: 0, animated: false })
  }
  // EV0-119: each page remembers where it was scrolled to while the app is open (lib/scrollKeep): Day by its day and
  // layout, Week by its week, All by its layout, Files (Month keeps its own: ui/MonthGrid, ui/CalendarViews). Under
  // another filter or saved view, with a note asked for, or a page never seen, it lands as it always did
  const placeKey = scope === "day" ? `day:${shown}:${view}` : scope === "week" ? `week:${shown}` : scope === "all" ? `all:${allView}` : scope
  const placeSig = JSON.stringify([vs.current?.id ?? null, filter])
  const restoreTo = useRef<number | null>(null)
  /** remember where the page is (`r`: as a scroll event tells it; else read now). Not while the page is landing: the
   *  browser's late scroll events then tell of the page before, or of a page still growing to its place */
  const keepNow = (key: string, sig: string, r?: { y: number; h: number; all: number }) => {
    if (Date.now() < landUntil.current || search != null || !scroll.current) return
    const el = node(scroll.current)
    const p = r ?? (el ? { y: el.scrollTop, h: el.clientHeight, all: el.scrollHeight } : at.current)
    const more = key === "all:list" ? listCtl.current?.shown() : key === "files" ? filesCtl.current?.shown() : undefined
    keepPlace(key, { y: p.y, sig, bottom: p.y + p.h >= p.all - 48, more })
  }
  // another page now: the one left is remembered as it stands (web: its scroller is still the old page while this draws)
  const placeNow = useRef({ key: placeKey, sig: placeSig })
  if (placeNow.current.key !== placeKey || placeNow.current.sig !== placeSig) {
    keepNow(placeNow.current.key, placeNow.current.sig)
    placeNow.current = { key: placeKey, sig: placeSig }
  }
  // Board, Recap, a tag page...: the page is remembered as it stands when the notes page closes
  const keepLast = useRef(keepNow)
  keepLast.current = keepNow
  useLayoutEffect(() => () => keepLast.current(placeNow.current.key, placeNow.current.sig), [])
  // a chunked page (All · List, Files) draws as many rows as it had, from its first frame
  const keptMore = keptPlace(placeKey, placeSig)?.more
  useLayoutEffect(() => {
    landUntil.current = Date.now() + 700
    atBottom.current = !(scope === "all" && allView === "list") // All · List opens at its top (its oldest notes)
    landAt.current = wantNote.current
    wantNote.current = null
    const k = landAt.current || search != null ? null : keptPlace(placeKey, placeSig)
    // at the end of today (the newest note) it lands at the end again, as on a first visit: new notes may have come since
    restoreTo.current = k && !(k.bottom && toEnd) ? k.y : null
    if (k && restoreTo.current != null) atBottom.current = !!k.bottom
    land()
    const raf = requestAnimationFrame(land)
    return () => cancelAnimationFrame(raf)
  }, [shown, view, allView, scope, search == null, seek, visit]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (Platform.OS !== "web") return
    const stop = () => { landUntil.current = 0 }
    const on = ["wheel", "touchmove", "keydown"] as const
    for (const e of on) window.addEventListener(e, stop, { passive: true, capture: true })
    return () => { for (const e of on) window.removeEventListener(e, stop, { capture: true }) }
  }, [])

  // the draft survives closing the app (saved by LiveComposer)
  useEffect(() => { prefs.get("draft").then((d) => d && !draft.get() && draft.set(d)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // the saved view; Tags used to be a Time | Tags switch inside Sessions ("sessionsMode"): migrate it once
  useEffect(() => {
    Promise.all([prefs.get("dayView"), prefs.get("sessionsMode")]).then(([v, mode]) => {
      if (mode != null) {
        prefs.set("sessionsMode", null)
        const next = initialDayView(null, v, mode)
        if (next !== v) prefs.set("dayView", next)
      }
      if (!params.view && !asked?.view) setView(initialDayView(null, v, mode))
    })
    if (!asked?.allView) prefs.get("allView").then((v) => setAllViewNow(initialAllView(v)))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { left = { scope, date } }, [scope, date])
  // leaving the day / view / scope (or opening search) ends select mode; Esc cancels it on web
  useEffect(() => setSelected(null), [date, view, scope, allView, search != null])
  useEffect(() => {
    if (Platform.OS !== "web" || !selected) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selected != null]) // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => sortNotes(live(s.notes)), [s.notes])
  const filtered = useMemo(() => applyFilter(all, filter), [all, filter]) // what List / Chat / Week / Month / All show
  const byDay = useMemo(() => notesByDay(filtered), [filtered]) // Week and Month: each day's notes, once
  // the later repeats of repeating notes, by day: worked out here for the days ahead, never stored (lib/plan)
  const ghosts = useMemo(() => toGhosts(filtered, ...ghostRange(today)), [filtered, today])
  const dayAll = useMemo(() => notesOnDay(all, date), [all, date])
  const dayNotes = useMemo(() => applyFilter(dayAll, filter), [dayAll, filter])
  // sessions keep their boundaries from all the day's notes; with a filter only matching notes ("5 of 11 notes")
  const daySessions = useMemo(() => filterSessionsBy(toSessions(dayAll), filter), [dayAll, filter])
  const [open, setOpen] = useDaySessionOpen(daySessions, wantSession)
  const dayTags = useMemo(() => filterTagGroupsBy(tagGroups(dayAll), filter), [dayAll, filter])
  // what the notes moved away from this day left behind (List, Sessions and Chat show them; they are not notes)
  const dayTraces = useMemo(() => tracesOnDay(filtered, date), [filtered, date])
  const tagList = useMemo(() => tagCounts(all), [all])
  // the tags used last: by what was written up to today (a note planned for next year is not "the latest")
  const recentTags = useMemo(() => {
    const used = new Map(tagCounts(upTo(all, today)).map((x) => [x.tag.toLowerCase(), x.last]))
    return [...tagList].sort((a, b) => (used.get(b.tag.toLowerCase()) ?? 0) - (used.get(a.tag.toLowerCase()) ?? 0)).map((t) => t.tag)
  }, [tagList, all, today])

  const move = (n: number) => {
    if (dateless(scope)) return // no date there (All, Files)
    if (scope === "month") return aim(monthCtl.current?.step(n) ?? null) // Month scrolls on, a month up or down (also ahead of today)
    const next = stepDate(scope, date, n, today)
    if (next === date) return
    Keyboard.dismiss()
    setDir(n)
    setWantSession(null)
    setDate(next)
  }
  const swipe = Gesture.Pan()
    .enabled(scope !== "day" && scope !== "all" && !(phone && scope === "month")) // Day, All: a swipe is the note's (All has no date) // phones' Month scrolls month after month: no sideways swipe
    .activeOffsetX([-30, 30])
    .failOffsetY([-14, 14])
    .onEnd((e) => {
      if (e.translationX < -60) runOnJS(move)(1)
      else if (e.translationX > 60) runOnJS(move)(-1)
    })

  // ---- writing ----
  const send = (extra: string[] = [], more: { status?: Status; star?: boolean } = {}) => {
    const files = att.files()
    const words = draft.get()
    const body = withAutoTags(tidyDraft(words), editing ? [] : extra).trimStart()
    if (!words.trim() && !files.length) return // a note may be files alone
    if (editing) {
      const undo = s.edit(editing.id, body, files, more) // a status / Important picked with "/" (EV0-132)
      att.restore()
      setEditing(null)
      draft.set("")
      prefs.get("draftBeforeEdit").then((d) => { draft.set(d ?? ""); prefs.set("draftBeforeEdit", null) })
      toast(t.noteEdited, undo)
      return
    }
    // on a day to come the note is written for that day, and the page stays there
    const ahead = scope === "day" && date > today
    // the filter shows To do (or Important only): the new note is one, so it stays in sight
    const added = s.add(body, files, ahead ? date : undefined, more)
    att.clear()
    draft.set("")
    if (ahead) return
    // All · List (EV0-117): the note is today's. The list is oldest first, so it lands at the end (one smooth scroll there),
    // unless notes planned for days to come follow it: then the page lands on it, tinted, as on a note opened from elsewhere
    if (scope === "all" && allView === "list") {
      listCtl.current?.toEnd()
      if (!matches(added, filter)) return // not one of the notes shown: the page stays where it is
      if (filtered.some((n) => shownAt(n) > shownAt(added))) findNote(added.id)
      else justSent.current = true
      return
    }
    if (scope !== "day" || dayKey(date) !== dayKey(today)) {
      setScope("day")
      setDate(today)
    }
    if (view === "tags") { /* the note joins its tag card; no scrolling */ }
    else if (view === "sessions") pinUntil.current = Date.now() + 600
    else justSent.current = true // one smooth scroll when the new note lands (see onContentSizeChange)
  }
  const startEdit = (n: Note) => {
    setTray(null)
    prefs.set("draftBeforeEdit", draft.get() || null)
    setEditing(n)
    draft.set(n.body)
    att.load(n.files ?? []) // its files wait above the words, each with its x
  }
  const cancelEdit = () => {
    setEditing(null)
    att.restore()
    prefs.get("draftBeforeEdit").then((d) => { draft.set(d ?? ""); prefs.set("draftBeforeEdit", null) })
  }
  const del = (n: Note) => {
    setTray(null)
    const undo = s.remove(n.id)
    toast(t.noteDeleted, undo)
  }
  /** one step back through every change (or forward again); if it happened on another day, that day opens */
  const back = (redo = false) => {
    const done = (redo ? s.redo : s.undo)?.()
    if (!done) return
    setTray(null)
    if (editing && done.notes.some((n) => n.id === editing.id)) cancelEdit()
    const days = done.notes.map((n) => dayKey(shownAt(n)))
    if (scope === "day" && days.length && !days.includes(dayKey(date))) { setDir(0); setWantSession(null); setDate(startOfDay(shownAt(done.notes[0]))) }
    toast((redo ? t.redid : t.undid)(done.what), () => stepBack.current(!redo), redo ? t.undo : t.redo)
  }
  const stepBack = useRef(back)
  stepBack.current = back
  // web: Cmd/Ctrl+Z and Shift with it (or Ctrl+Y), except where there are words to undo
  const canStep = search == null && !selected
  useEffect(() => {
    if (!web || !canStep) return
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(), el = document.activeElement as HTMLInputElement | null
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing || (k !== "z" && k !== "y") || (k === "y" && e.metaKey)) return
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.value) return
      if (document.querySelector("[aria-modal=true]")) return
      e.preventDefault()
      stepBack.current(k === "y" || e.shiftKey)
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [canStep])
  const startSelect = (n: Note) => {
    setTray(null)
    Keyboard.dismiss()
    setTimeout(() => setSelected([n.id]), TRAY_MS) // the tray closes first: select mode draws the rows anew
  }
  const delSelected = () => {
    if (!selected?.length) return
    const undo = s.removeMany(selected)
    toast(t.deletedN(selected.length), undo)
    setSelected(null)
  }
  const selSet = useMemo(() => (selected ? new Set(selected) : null), [selected])

  // ---- a note's options: the strip above the writing box, or the phones' sheet ----
  const area = useRef<ViewInstance>(null)
  const room = () => { const el = node(scroll.current); return el ? { y: el.scrollTop, h: el.clientHeight, all: el.scrollHeight } : at.current }
  const setTray = (place: Place | null, note?: Note, row?: ViewInstance | null) => {
    if ((place?.key ?? null) === tray) return
    if (place && note) {
      Keyboard.dismiss()
      // a popup: the list stays as it is. Where the popup would cover its own note, it stands right above the note
      const show = (top: number | null) => { setPopTop(top); setPicked({ place, id: note.id }) }
      const a = area.current
      if (!row || !a || sheet) return show(null)
      let shown = false
      const once = (top: number | null) => { if (!shown) { shown = true; show(top) } }
      row.measureInWindow((_x, y, _w, h) => a.measureInWindow((_ax, ay, _aw, ah) => once(stripTop(y - ay, y + h - ay, ah, TRAY_H, TRAY_GAP))))
      setTimeout(() => once(null), 120) // never measured: its usual place
    } else {
      const r = room()
      atBottom.current = r.y + r.h >= r.all - 64
      setPicked(null)
    }
  }
  useEffect(() => { if (web) document.documentElement.toggleAttribute("data-press", press) }, [press])
  const pickedNote = useMemo(() => (picked ? all.find((n) => n.id === picked.id) ?? null : null), [all, picked])
  useEffect(() => { if (picked && !pickedNote) setPicked(null) }, [picked, pickedNote]) // the note is gone (deleted elsewhere)
  const pickedAt = useMemo(() => (picked && pickedNote ? { note: pickedNote, place: picked.place } : null), [picked, pickedNote])
  useEffect(() => setPicked(null), [date, view, scope, search != null])
  // the strip: a tap anywhere else closes it (a scroll does not), so does Esc. (The sheet has both of its own.)
  useEffect(() => {
    if (!web || !tray || sheet) return
    const click = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest?.("[data-tray]")) act.current.setTray(null) }
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) act.current.setTray(null) }
    document.addEventListener("click", click, true)
    window.addEventListener("keydown", key)
    return () => { document.removeEventListener("click", click, true); window.removeEventListener("keydown", key) }
  }, [tray, sheet])
  // web: a mouse drag selects text, so the notes' swipe never hears of the mouse (a finger or pen still swipes)
  useEffect(() => {
    const el = area.current as unknown as HTMLElement | null
    if (!web || !el?.addEventListener || (scope !== "day" && !(scope === "all" && allView === "list"))) return
    const f = (e: PointerEvent) => { if (e.pointerType === "mouse") e.stopPropagation() }
    el.addEventListener("pointerdown", f, true)
    return () => el.removeEventListener("pointerdown", f, true)
  }, [scope, allView, search != null])
  const [reader, setReader] = useState(false)
  useEffect(() => {
    if (web) return
    AccessibilityInfo.isScreenReaderEnabled().then(setReader)
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setReader)
    return () => sub.remove()
  }, [])

  /** a repeating note set to Done has its next one made with it: say when that is (Undo takes both back) */
  const setStatus = (n: Note, status: Note["status"]) => {
    const next = s.setStatus(n.id, status)
    if (next) toast(t.plan.nextOn(dates.dayBar(lang, shownAt(next), false)), () => stepBack.current())
  }
  const handlers: RowHandlers = {
    lastAdded: s.lastAdded,
    selected: selSet,
    tray, reader, press, recent: recentTags,
    setTray,
    onToggle: (n) => setSelected((x) => (x ? toggleGroup(x, [n.id]) : x)),
    onToggleSession: (ss) => setSelected((x) => (x ? toggleGroup(x, ss.notes.map((n) => n.id)) : x)),
    onStatus: (n) => setStatus(n, nextStatus(n.status)),
    onDone: (n) => setStatus(n, n.status === "done" ? undefined : "done"),
    onCheck: (n, line) => s.edit(n.id, toggleCheck(n.body, line)),
    onChange: (before, after, place) => {
      const write = () => { if (after.body !== before.body) s.edit(before.id, after.body); else setStatus(before, after.status) }
      if (staysPut(before, after, place, []) && matches(after, filter)) return write()
      setTray(null) // the note moves away (to the finished ones, another tag, out of the filter): close first
      setTimeout(write, TRAY_MS)
    },
    onMove: (n) => {
      setTray(null) // the note leaves this day (its trace stays): close first
      setTimeout(() => toast(t.movedToToday, s.moveToToday(n.id)), TRAY_MS)
    },
    // a trace leads to the day the note is on now (in Sessions: with its session open)
    onTrace: (x) => {
      const to = startOfDay(x.to)
      Keyboard.dismiss()
      setDir(to > date ? 1 : -1)
      findNote(x.note.id)
      setWantSession(toSessions(notesOnDay(all, to)).find((ss) => ss.notes.some((n) => n.id === x.note.id))?.id ?? null)
      setDate(to)
    },
    onEdit: startEdit, onDelete: del, onSelect: startSelect,
    onAttach: (n) => { setTray(null); addTo(n) },
    onText: (n) => { setTray(null); setTextOf(n) },
    onPlan: (n) => { setTray(null); setPlanning(n.id) },
    onStar: (n) => s.setStar(n.id, !n.star),
    onCopy: (n) => { setTray(null); rememberCopy(n.body); Clipboard.setStringAsync(unmark(n.body)); toast(t.copied) },
    flash,
    onFlashRow: (row) => {
      if (web || !row || flash?.id !== landAt.current) return
      flashRow.current = row
      if (Date.now() < landUntil.current) land()
    },
  }
  // the rows get one lasting set of handlers, so typing in the composer does not draw every note again
  const act = useRef(handlers)
  act.current = handlers
  const h = useMemo(() => {
    const out: any = {}
    for (const k of Object.keys(act.current) as (keyof RowHandlers)[]) out[k] = typeof act.current[k] === "function" ? (...a: unknown[]) => (act.current[k] as any)(...a) : act.current[k]
    return out as RowHandlers
  }, [s.lastAdded, selSet, tray, reader, press, recentTags, flash])

  // ---- the date (phones, Day: the big title block, later the bar; otherwise the bar) ----
  const isToday = dayKey(date) === dayKey(today)
  const tight = phone || winW < 860 // the bar has little room: the short forms
  // the smallest phones (iPhone SE, 320 wide): "21 Dec" without the weekday, so ‹ › and the icons keep clear of it
  // "Today · Tue 15 Dec" from 1000 wide: below that the date with its › would reach the span switch in the middle, and the
  // switch would have to move aside on Day only
  const bar = dateless(scope) ? "" : scope === "day" ? (tight || winW < 1000 ? (winW < 350 && !isToday ? dates.dayMonth(lang, date) : dates.dayBar(lang, date, isToday)) : dates.dayFull(lang, date, isToday))
    : scope === "week" ? dates.range(lang, weekDays(date)[0], weekDays(date)[6])
    : tight ? dates.monthYearShort(lang, monthAt) : dates.monthYear(lang, monthAt)
  const narrowed = !isEmpty(filter)
  // phones: the title of the one top row, and its small grey line (the date or year, the view, the filter in short)
  const yearOf = (x: number) => new Date(x).getFullYear()
  const navTitle = scope === "day" ? dates.dayBar(lang, date, isToday) : scope === "week" ? dates.range(lang, weekDays(date)[0], weekDays(date)[6])
    : scope === "month" ? dates.month(lang, monthAt) : t.scopes[scope]
  const navSub = useMemo(() => {
    const when = scope === "day" ? (isToday ? dates.dayBar(lang, date, false) : yearOf(date) !== yearOf(today) ? dates.year(lang, date) : "")
      : scope === "week" ? (yearOf(weekDays(date)[6]) !== yearOf(today) ? dates.year(lang, weekDays(date)[6]) : "")
      : scope === "month" ? dates.year(lang, monthAt) : ""
    // a saved view says its name; its filter only once it was changed (a filter of the moment: always)
    const ps = !vs.current || vs.edited ? pieces(filter, words) : []
    const STATUS_SIGN: Record<string, string> = { "s:todo": "○ ", "s:doing": "◐ ", "s:done": "● " }
    const f = ps.slice(0, 2).map((p) => (p.tag ? `#${p.tag.replace(/^#/, "")}` : `${STATUS_SIGN[p.key] ?? ""}${p.label}`)).join(" · ") + (ps.length > 2 ? ` +${ps.length - 2}` : "")
    return [when, viewName ?? "", f].filter(Boolean).join(" · ")
  }, [scope, date, isToday, monthAt, today, lang, vs.current, vs.edited, filter, words, viewName]) // eslint-disable-line react-hooks/exhaustive-deps
  // a filter of tags only keeps the words it always had
  const noMatch = filter.statuses.length || filter.star ? t.saved.emptyFilter : t.filterEmpty
  const empty = viewName ? t.saved.emptyDay(viewName) : narrowed && dayAll.length ? noMatch : isToday ? t.emptyToday : date > today ? t.emptyFuture : t.emptyDay
  // is today on the page? Away from it, "Today" in the bar leads back
  const away = scope === "day" ? !isToday : scope === "week" ? !sameSpan("week", date, today) : scope === "month" && monthAt !== monthStart(today)

  const glide = dir === 1 || dir === -1 ? { dx: 25 * dir, ms: 260 } : dir ? { dx: GLIDE.dx * Math.sign(dir), ms: GLIDE.ms } : { dx: 0, ms: 160 }
  const setDayView = (v: DayView) => { setView(v); prefs.set("dayView", v) }
  // Day's layouts are behind one button (the layout's own icon), on Day only
  const VIEW_ICON: Record<DayView, IconName> = { list: "list", sessions: "sessions", tags: "tag", chat: "chat" }
  const pickView = (k: string) => {
    Keyboard.dismiss() // switching view with the keyboard up crashed in Expo Go on iOS
    setDir(0)
    setDayView(k as DayView)
  }
  const ALL_ICON: Record<AllLayout, IconName> = { coming: "boxes", list: "list" }
  const pickAllView = (k: string) => {
    Keyboard.dismiss()
    setDir(0)
    setTray(null)
    setAllViewNow(k as AllLayout)
    prefs.set("allView", k)
  }
  const goToday = () => {
    Keyboard.dismiss()
    setTray(null)
    setDir(scope === "month" || isToday ? 0 : date > today ? -1 : 1)
    setWantSession(null)
    setDate(today)
    if (scope === "month") aim(monthCtl.current?.toDay(today) ?? null)
  }
  const pickSpan = (k: Span) => {
    if (k === scope) return away ? goToday() : undefined // the span in use, once more: back to today
    Keyboard.dismiss()
    setTray(null)
    setDir(2 * Math.sign(SPANS.indexOf(k) - SPANS.indexOf(scope))) // along the switch: to the right, it comes from the right
    setWantSession(null)
    setScope(k)
    if (k === "month") setMonthAt(monthStart(date))
    // leaving Month (the month scrolled to): the month in sight is the one that opens, this month at today
    const to = scope === "month" && monthStart(date) !== monthAt ? (monthAt === monthStart(today) ? today : monthAt) : date
    setDate(to)
  }
  // a saved view remembers the span it was left in: a switch to it goes back there. Opening the app in a view starts in
  // its span (All notes starts in Day, as ever)
  const settled = useRef(false)
  const asking = useRef(false) // web: the address asks for another view or filter than the one in use
  const expect = useRef<Span | null>(null) // a span asked for, not on the page yet: nothing is remembered before it is
  const toSpan = useRef(pickSpan)
  toSpan.current = pickSpan
  useEffect(() => {
    if (!vs.ready || settled.current) return
    settled.current = true
    const sp = vs.current && !params.scope && !asked ? vs.spanNow() : undefined
    if (sp && sp !== scope) { expect.current = sp; toSpan.current(sp); setDir(0) }
  }, [vs.ready]) // eslint-disable-line react-hooks/exhaustive-deps
  // each view picked moves to its span once: back from Board or a tag page, the span it was left on (not the view
  // picked long before); a view picked on another page (Board's menu) still moves when this page opens
  useEffect(() => {
    if (!vs.jump || vs.jump.n <= jumped) return
    jumped = vs.jump.n
    if (vs.jump?.span && vs.jump.span !== scope) { expect.current = vs.jump.span; toSpan.current(vs.jump.span); setDir(0) }
  }, [vs.jump]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (asking.current) { asking.current = false; return } // the view asked for comes with the next drawing
    if (!settled.current || (expect.current && expect.current !== scope)) return
    expect.current = null
    vs.rememberSpan(scope)
  }, [scope, visit]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the address (web, EV0-141) ----
  /** the saved view and the filter an address asks for; a view or a tag that is gone is left out */
  const askFilter = (p: UrlPage) => {
    const saved = p.saved === IMPORTANT || vs.views.some((v) => v.id === p.saved) ? p.saved : null
    const has = new Set(tagList.map((x) => x.tag.toLowerCase()))
    const f = p.filter && { ...p.filter, tags: p.filter.tags.filter((x) => has.has(x.toLowerCase())) }
    const want = f && !isEmpty(f) ? f : null
    const own = saved ? vs.current?.id === saved && !vs.edited : isEmpty(vs.filterAt(p.scope))
    if ((vs.current?.id ?? null) === saved && (want ? sameFilter(want, vs.filterAt(p.scope)) : own)) return false
    vs.restore(saved, want, p.scope)
    return true
  }
  // an address with a filter of its own: before the first frame is painted
  useLayoutEffect(() => { if (asked && askFilter(asked)) { asking.current = true; setVisit((k) => k + 1) } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const show = (p: UrlPage) => {
    Keyboard.dismiss()
    setTray(null)
    setSearch(null)
    for (const shut of [setSide, setMenu, setSettings, setDateMenu, setViewMenu]) shut(false)
    vs.open(null)
    setPlanning(null)
    setMarkAt(null)
    setDir(0)
    setWantSession(null)
    findNote(null)
    setScope(p.scope)
    if (p.date != null) { setDate(p.date); setMonthAt(monthStart(p.date)) }
    if (p.view) setDayView(p.view)
    if (p.allView) { setAllViewNow(p.allView); prefs.set("allView", p.allView) }
    askFilter(p)
    setVisit((k) => k + 1)
  }
  const aim = usePageUrl({
    now: { scope, date, month: monthAt, view, allView, saved: vs.current?.id ?? null, edited: vs.edited, filter },
    today, panel: vs.panel?.k === "filter", views: useMemo(() => [IMPORTANT, ...vs.views.map((v) => v.id)], [vs.views]), show,
  })
  useBackCloses(search != null, () => setSearch(null))

  /** an empty day to come opens ready to write (web: the cursor is in the writing box) */
  const compose = useRef<ViewInstance>(null)
  const addOn = (day: number) => {
    openDay(day)
    if (web) setTimeout(() => (compose.current as unknown as HTMLElement | null)?.querySelector<HTMLElement>("textarea,[contenteditable=true]")?.focus(), 260)
  }
  /** All: a month opens Month there (this month: at today) */
  const openMonth = (first: number) => {
    setDir(0)
    setWantSession(null)
    setMonthAt(first)
    setDate(first === monthStart(today) ? today : first)
    setScope("month")
  }
  /** Week, Month and All lead to a day: it opens in Day, in the layout in use; with a note, at that note (in Sessions: its session open) */
  const openDay = (day: number, note?: Note) => {
    Keyboard.dismiss()
    setDir(0)
    findNote(note?.id ?? null)
    setWantSession(note ? toSessions(notesOnDay(all, day)).find((ss) => ss.notes.some((n) => n.id === note.id))?.id ?? null : null)
    setScope("day")
    setDate(day)
  }
  // a reminder's Open (or a tap on it): that note's day (ui/Alerts)
  useAlertOpen((id, day) => { setSearch(null); setSelected(null); setTray(null); setPlanning(null); openDay(startOfDay(day), all.find((n) => n.id === id)) })
  const stepOf = dateless(scope) ? "day" : scope
  const steps: Steps = { back: () => move(-1), next: () => move(1), last: false, labels: [t.back1[stepOf], t.next1[stepOf]] }
  const pickDate = () => { Keyboard.dismiss(); setTray(null); setDateMenu(true) }
  // the calendar under the date, on every span: a day to jump to (Week: to its week; Month scrolls to it), and Today
  const calendar = dateMenu ? (
    <Calendar notes={filtered} date={scope === "month" && monthStart(date) !== monthAt ? monthAt : date} today={today} span={scope}
      onDay={(d) => {
        setDateMenu(false)
        setDir(scope === "month" ? 0 : d > date ? 1 : d < date ? -1 : 0)
        setWantSession(null)
        setDate(d)
        if (scope === "month") aim(monthCtl.current?.toDay(d) ?? null)
      }} />
  ) : null
  const onMark = useCallback((d: number, id?: string) => { Keyboard.dismiss(); setTray(null); setMarkAt({ day: d, id }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // the date's menu: the calendar, then a mark for the day shown (Day; elsewhere the day the page stands on)
  const dateMenuBody = dateMenu ? (
    <>
      {calendar}
      <Pressable onPress={() => { setDateMenu(false); onMark(date) }} accessibilityRole="button" {...({ dataSet: { datemark: dayKey(date) } } as object)}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 9, minHeight: 42, marginTop: 4, borderTopWidth: 1, borderTopColor: th.hair, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name="plus" size={14} sw={1.7} color={th.sub} />
        <Text style={(lang === "zh" ? cjk : inter)(500, 14, { color: th.ink })}>{t.marks.markFor(dates.dayBar(lang, date, dayKey(date) === dayKey(today)))}</Text>
      </Pressable>
    </>
  ) : null
  const dayMarks = scope === "day" && s.marks.length > 0 ? <DayMarksRow marks={s.marks} day={date} crossed={s.isCrossed(dayKey(date))} onMark={onMark} plus={false} /> : null
  // web: ← and → like ‹ and ›, unless the keys have something else to do
  const idle = search == null && !selected && !tray && !dateMenu && !vs.panel && !viewMenu && !menu && !side && !settings && !planning && !markAt
  const step = useRef(move)
  step.current = move
  useEffect(() => {
    if (!web || !idle) return
    const key = (e: KeyboardEvent) => {
      const n = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0, el = document.activeElement as HTMLElement | null
      if (!n || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return
      if (window.getSelection()?.toString() || document.querySelector("[aria-modal=true]")) return
      step.current(n)
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [idle])
  // the filter's pieces as chips beside the button: only for a filter of the moment (a view says what it is in the title)
  const chips = useMemo(() => (vs.current ? [] : pieces(filter, words)), [vs.current, filter, words])
  const openFilter = () => (Keyboard.dismiss(), setTray(null), vs.open({ k: "filter" }))
  const filterBtn = <View {...({ dataSet: { filterbtn: narrowed ? "on" : "off" } } as object)}><IconButton icon="filter" on={narrowed} badge={!phone && !chipsFit && chips.length ? chips.length : undefined} label={narrowed ? t.saved.filterOn : t.saved.filter} onPress={openFilter} /></View>
  const searchBtn = <IconButton icon="search" label={t.search} onPress={() => setSearch("")} />
  const q = search?.trim().toLowerCase() ?? ""
  const results = q ? filtered.filter((n) => n.body.toLowerCase().includes(q) || plain(n.body).toLowerCase().includes(q) || !!n.files?.some((f) => f.name.toLowerCase().includes(q))).reverse().slice(0, 60) : []

  // Classic keeps the date while selecting: its bar at the bottom has everything
  const selTop = !!selected && !classic
  const selecting = selTop ? (
    <Text style={(lang === "zh" ? cjk : inter)(600, phone ? 16 : 20, { color: th.ink })}>{selected.length ? t.selected(selected.length) : t.selectThoughts}</Text>
  ) : undefined
  const cancelBtn = (
    <Pressable onPress={() => setSelected(null)} accessibilityRole="button" accessibilityLabel={t.cancelSelection} hitSlop={12} style={({ pressed }) => [{ paddingRight: 8.5, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={cjk(400, 14, { color: th.sub })}>{t.cancel}</Text>
    </Pressable>
  )

  const notesView = useMemo(() => {
    if (classic) return view === "tags" ? <ClassicTags groups={dayTags} h={h} empty={empty} /> : view === "sessions" ? <ClassicSessions sessions={daySessions} traces={dayTraces} h={h} open={open} setOpen={setOpen} empty={empty} />
      : view === "chat" ? <ClassicChat sessions={daySessions} traces={dayTraces} h={h} empty={empty} /> : <ClassicList notes={dayNotes} sessions={daySessions} traces={dayTraces} h={h} empty={empty} />
    if (view === "tags") return <DayTags groups={dayTags} h={h} empty={empty} />
    if (view === "sessions") return <DaySessions sessions={daySessions} traces={dayTraces} h={h} open={open} setOpen={setOpen} empty={empty} />
    return view === "chat" ? <DayChat sessions={daySessions} traces={dayTraces} h={h} empty={empty} /> : <DayList notes={dayNotes} sessions={daySessions} traces={dayTraces} h={h} empty={empty} />
  }, [classic, view, dayTags, daySessions, dayNotes, dayTraces, h, open, setOpen, empty])

  const again = visit ? `-${visit}` : ""

  // ---- layout ----
  const undoBelow = phone || winW < 720 // no room for a fourth button at the top: it stands beside the writing box
  const day = scope === "day"
  const chat = day && view === "chat"
  const allList = scope === "all" && allView === "list"
  const colW = Math.min(winW, COLUMN_MAX) - 2 * EDGE
  // wide: long lines never run under the element (its own column on the right); Chat's bubbles keep to the right themselves
  const textW = phone || chat || classic || !day ? undefined : aside && th.element ? colW - ASIDE : Math.min(colW, 720)
  const listW = useArcWidth() // All · List: as wide as the tag page's words
  // the strip with a note's options floats over the end of the notes' area: from where the notes' words begin to the end
  // of their column (Chat: under the bubbles, at the right)
  const pad = classic ? 18 : EDGE, colRight = classic ? (chat ? 20 : view === "list" ? 50 : 48) : EDGE
  const wordsAt = classic ? (view === "list" ? 40 + 74 : view === "sessions" ? 38 + 45 : 38 + 48) : pad + (view === "tags" ? 22 : 23 + 54)
  const allW = Math.min(Math.min(winW, COLUMN_MAX) - 2 * EDGE, 760) // All: under its column
  const stripAt = allList ? { left: (classic ? 18 : th.surface === "glass" ? 12 : EDGE) - 4, width: (listW ?? colW) + 28 } // over the words
    : scope === "all" ? { left: (Math.min(winW, COLUMN_MAX) - allW) / 2, width: allW }
    : chat ? { right: colRight, width: Math.min(Math.min(winW, COLUMN_MAX) - 2 * colRight, Math.max(560, bubbleMax(winW, false, colRight))) }
    : { left: wordsAt - 14, right: colRight, maxWidth: 840 }
  // the notes' area and Chat's bubbles: measured into refs, as the area changes height on every frame the keyboard moves.
  // State (a new render of the whole page) only for what is drawn from them: Week's height, Chat's crowded element (EV0-111)
  const areaRef = useRef(0), chatRef = useRef(0)
  const [areaH, setAreaH] = useState(0) // kept up to date in Week only (its rows share the height; no keyboard there)
  const [crowded, setCrowded] = useState(false)
  const fit = useRef(() => {})
  fit.current = () => {
    if (scope === "week") setAreaH(areaRef.current)
    setCrowded(phone && chat && areaRef.current > 0 && chatRef.current > areaRef.current - (short ? 84 : 92))
  }
  useEffect(() => fit.current(), [scope, phone, chat, short])
  // the page's margins: Week and Month reach a little further out than a day's lines of words
  const glass = th.surface === "glass"
  const padX = classic ? (phone ? (day ? 12 : 10) : 18) : day ? (chat && phone ? 20 : EDGE) : phone ? (glass ? 10 : 14) : glass ? 12 : EDGE
  const padTop = classic ? 12 : phone ? (chat ? 12 : day ? 10 : glass ? 8 : 2) : 14, padBottom = phone ? (classic ? 10 : 14) : 24
  // the top row's icons: [layout] [undo] filter search. The layout button's panel opens under it
  const iconW = classic ? 48 : 37, layoutRight = columnLeft(winW) + (classic ? 18 : EDGE - 8.5) + iconW * (undoBelow ? 2 : 3) - (classic ? 10 : 2)

  // "Date & repeat": the note it is open for; saving it says where the note stands now
  const planNote = useMemo(() => (planning ? all.find((n) => n.id === planning) ?? null : null), [all, planning])
  const planSheet = (
    <PlanSheet note={planNote} today={today} notes={filtered} onClose={() => setPlanning(null)}
      onSave={(n, p) => { setPlanning(null); toast(t.plan.setFor(dates.dayBar(lang, p.day, false)), s.setPlan(n.id, p)) }}
      onRemove={(n) => { setPlanning(null); toast(t.plan.removed, s.setPlan(n.id, null)) }} />
  )
  // on a day to come the writing box says what it is for
  const planDay = day && date > today ? dates.dayBar(lang, date, false) : null
  const planWords = useMemo(() => (planDay ? { writePlaceholder: t.planFor(planDay), write: t.planFor(planDay) } : null), [planDay, t])

  // the Files tab's search: the same field, the results stay tiles (a note's words or a file's name)
  if (search != null && scope === "files") return (
    <Screen balls="list">
      <SearchPanel q={search} setQ={setSearch} results={[]} placeholder={t.gallery.search} onClose={() => setSearch(null)} onPick={() => {}}>
        <FilesView notes={filtered} today={today} q={search} onDay={(d, n) => { setSearch(null); openDay(d, n) }} view={viewName} narrowed={narrowed} onShowAll={() => vs.setFilter(NO_FILTER)} />
      </SearchPanel>
    </Screen>
  )
  if (search != null) return (
    <Screen balls="list">
      <SearchPanel q={search} setQ={setSearch} results={results} within={viewName ? t.saved.inView(viewName) : narrowed ? t.saved.filtered : undefined} onClose={() => setSearch(null)} textW={textW ?? (aside && th.element ? colW - ASIDE : phone ? undefined : 720)}
        onPick={(n) => { setSearch(null); setDir(0); findNote(n.id); setScope("day"); setDate(startOfDay(shownAt(n))); setView("list") }} />
    </Screen>
  )

  return (
    <Screen still={!!came} balls={dateless(scope) ? "week" : scope !== "day" ? scope : view === "tags" ? "sessions" : view}>
      <View style={{ flex: 1 }}>
      {phone ? (
        <View {...({ dataSet: { spannow: scope } } as object)}>
          <NavBar plain={selecting} onMenu={() => (Keyboard.dismiss(), setTray(null), setSide(true))} title={navTitle} sub={selTop ? undefined : navSub}
            onTitle={dateless(scope) ? undefined : pickDate} titleLabel={dateless(scope) ? navTitle : `${navTitle}, ${t.calendar}`} steps={dateless(scope) || selected ? undefined : steps}
            right={selTop ? cancelBtn : <>
              {filterBtn}
              {searchBtn}
              <TodayIcon day={today} onPress={goToday} />
            </>} />
        </View>
      ) : (
        <TopRow
          left={selecting ?? (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <TitleButton big={viewName ?? t.appName} small={vs.current ? [vs.current.builtIn ? "" : t.saved.hint(filter.tags.length, filter.statuses.length, filter.star), vs.edited ? t.saved.changed : ""].filter(Boolean).join(" · ") : undefined} label={t.menu} onPress={() => (Keyboard.dismiss(), setTray(null), setMenu(true))} />
              {!dateless(scope) && <View onLayout={(e) => setDateX(e.nativeEvent.layout.x)} style={{ marginLeft: winW < 720 ? 6 : 14 }}><DateNav steps={steps} label={bar} onPress={pickDate} pressLabel={t.calendar} /></View>}
            </View>
          )}
          centre={selTop ? undefined : <SpanSwitch value={scope} onChange={pickSpan} />}
          chips={selTop ? undefined : (room) => <FilterChips room={room} filter={chips} onClear={() => vs.setFilter(NO_FILTER)} onOpen={openFilter} onFit={setChipsFit} />}
          right={selTop ? cancelBtn : <>
            {/* Day only; Week and Month keep its place free, so nothing beside it moves */}
            {/* away from today: "Today" leads back (Week and Month: in the free place) */}
            {away && <View style={{ marginRight: classic ? 0 : 8 }}><TodayButton onPress={goToday} /></View>}
            {day ? <View {...tip(t.changeView)} {...({ dataSet: { layoutbtn: view } } as object)}><IconButton icon={VIEW_ICON[view]} label={t.changeView} onPress={() => (Keyboard.dismiss(), setTray(null), setViewMenu(true))} /></View>
              : scope === "all" ? <View {...tip(t.side.allLayout)} {...({ dataSet: { layoutbtn: `all-${allView}` } } as object)}><IconButton icon={ALL_ICON[allView]} label={t.side.allLayout} onPress={() => (Keyboard.dismiss(), setTray(null), setViewMenu(true))} /></View>
              : away ? null : <View style={{ width: classic ? 38 : 35 }} />}
            {!undoBelow && <View {...tip(t.undoLast)}><IconButton icon="undo" label={t.undoLast} off={!s.undo || !!selected} onPress={() => back()} /></View>}
            {filterBtn}
            {searchBtn}
          </>} />
      )}
      {/* phones: the spans, the day's layouts, the views, Board, Recap and Settings are in the side menu */}
      {phone && <Drawer open={side} onClose={() => setSide(false)} scope={scope} onSpan={(k) => k !== scope && pickSpan(k)} view={view} onView={pickView} allView={allView} onAllView={pickAllView} onSettings={() => setSettings(true)} />}
      {phone && <Menu open={settings} onClose={() => setSettings(false)} only="settings" />}
      {phone ? <Drop open={dateMenu} onClose={() => setDateMenu(false)} top={top + navH}>{dateMenuBody}</Drop>
        : <Popover open={dateMenu} onClose={() => setDateMenu(false)} width={336} pad={16} light origin="top left" at={{ top: top + 62, left: Math.max(8, Math.min(winW - 344, columnLeft(winW) + (classic ? 18 : EDGE) + dateX - 10)) }}>{dateMenuBody}</Popover>}
      {!phone && <Menu open={menu} onClose={() => setMenu(false)} />}
      {!phone && <PickMenu open={viewMenu} onClose={() => setViewMenu(false)} onPick={scope === "all" ? pickAllView : pickView} right={layoutRight}
        items={scope === "all" ? ALL_VIEWS.map((k) => ({ key: k, label: t.allViews[k], icon: ALL_ICON[k], on: allView === k }))
          : DAY_VIEWS.map((k) => ({ key: k, label: t.views[k], icon: VIEW_ICON[k], on: view === k }))} />}
      {phone && !selTop && <FilterStrip filter={chips} onClear={() => vs.setFilter(NO_FILTER)} onOpen={openFilter} />}
      <TextPage note={textOf} onClose={() => setTextOf(null)} />
      {sheet && <NoteSheet at={pickedAt} h={h} onClose={() => setTray(null)} />}
      {planSheet}
      <MarkSheet at={markAt} onClose={() => setMarkAt(null)} onOpen={setMarkAt} />

      <GestureDetector gesture={swipe} touchAction="pan-y">
        <View ref={area} style={{ flex: 1 }} onLayout={(e) => {
          areaRef.current = e.nativeEvent.layout.height
          fit.current()
          at.current.h = e.nativeEvent.layout.height
          // the composer grew (a longer draft, the Aa row) or the keyboard came up: the newest note stays in sight
          if ((toEnd || allList) && atBottom.current) requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: false }))
        }}>
          {phone ? chat && <Backdrop place="chat" crowded={crowded} dim={!!tray} /> : aside && (day || allList) && <Backdrop place={chat ? "chat" : "aside"} />}
          {/* Month scrolls by itself, month after month: it stands in the page's own scroller's place */}
          {scope === "month" ? (
            <Enter key={`month${again}`} hook="content" dx={glide.dx} duration={glide.ms} layer={false} style={{ flex: 1 }}>
              {(() => {
                const mp = { ctl: monthCtl, byDay, ghosts, date, today, onDay: openDay, onAdd: addOn, marks: s.marks, crossed: s.isCrossed, onMark, onMonth: setMonthAt, empty: viewName ? t.saved.emptyDay(viewName) : narrowed ? noMatch : t.emptyDay,
                  pad: { x: padX, top: padTop, bottom: padBottom }, keep: placeSig, onPick: (d: number) => { setDir(0); setWantSession(null); setDate(d) } }
                return phone ? <MonthGrid {...mp} /> : <MonthView {...mp} />
              })()}
            </Enter>
          ) : (
            <ScrollView ref={scroll} {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1, marginHorizontal: -BLEED }}
              contentContainerStyle={{ paddingHorizontal: padX + BLEED, paddingTop: padTop, paddingBottom: padBottom, flexGrow: 1 }}
              keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
              scrollEventThrottle={32}
              onScrollBeginDrag={() => { landUntil.current = 0 }}
              onScrollEndDrag={() => keepNow(placeKey, placeSig)}
              onMomentumScrollEnd={() => keepNow(placeKey, placeSig)}
              onScroll={(e) => {
                const { contentOffset: o, contentSize: c, layoutMeasurement: m } = e.nativeEvent
                at.current = { y: o.y, h: m.height, all: c.height }
                keepNow(placeKey, placeSig, at.current)
                if (Date.now() >= landUntil.current && !tray) atBottom.current = o.y + m.height >= c.height - 48
                if (scope === "files" && o.y + m.height >= c.height - 400) filesCtl.current?.more()
                if (allList && o.y + m.height >= c.height - 800) listCtl.current?.more()
              }}
              onContentSizeChange={(_w, all) => {
                at.current.all = all
                if (Date.now() < landUntil.current && !justSent.current) return land()
                // All · List: a note just written, at the end of the list: one smooth scroll to it
                if (allList && justSent.current) { justSent.current = false; atBottom.current = true; return scroll.current?.scrollToEnd({ animated: true }) }
                if (!toEnd) return
                if (!atBottom.current && !justSent.current && Date.now() >= pinUntil.current) return
                // after sending: one smooth scroll; a session growing: stay pinned
                if (Date.now() < pinUntil.current) return scroll.current?.scrollToEnd({ animated: false })
                scroll.current?.scrollToEnd({ animated: justSent.current })
                justSent.current = false
              }}>
              {/* Enter, not Reanimated's FadeIn presets: on the web those paint the new page fully for a frame first, then
                  hide it and fade it in (the bar's weekday letters / All's blocks blinked when switching spans) */}
              <Enter key={(day ? `${shown}-${view}` : scope === "all" ? `${shown}-${allView}` : shown) + again} style={allList ? (listW ? { maxWidth: listW } : null) : textW ? { maxWidth: textW } : null} onLayout={(e) => { chatRef.current = e.nativeEvent.layout.height; if (chat) fit.current() }}
                layer={false} hook="content" dx={glide.dx} duration={glide.ms}>
                {/* switching view / day unmounts every row at once: skip their per-row exit fades (they are only meant
                    for deleting a note) — on iOS a mass of exit animations here crashed Expo Go */}
                <LayoutAnimationConfig skipExiting>
                {dayMarks}
                {day && notesView}
                {scope === "week" && <WeekView byDay={byDay} ghosts={ghosts} date={date} today={today} room={areaH - padTop - padBottom} onDay={openDay} onAdd={addOn} marks={s.marks} crossed={s.isCrossed} onMark={onMark} />}
                {allList && <AllList ctl={listCtl} start={keptMore} h={h} notes={filtered} tags={filter.tags} empty={viewName ? t.saved.emptyAll(viewName) : narrowed ? noMatch : t.allEmpty} />}
                {scope === "all" && !allList && <AllView notes={filtered} today={today} h={h} onDay={openDay} onMonth={openMonth} empty={viewName ? t.saved.emptyAll(viewName) : narrowed ? noMatch : t.allEmpty} />}
                {scope === "files" && <FilesView ctl={filesCtl} start={keptMore} notes={filtered} today={today} onDay={openDay} view={viewName} narrowed={narrowed} onShowAll={() => vs.setFilter(NO_FILTER)} />}
                </LayoutAnimationConfig>
              </Enter>
            </ScrollView>
          )}
          {!sheet && <TrayStrip at={pickedAt} h={h} style={stripAt} top={popTop} />}
        </View>
      </GestureDetector>

      {selected ? (
        <Animated.View key="select" entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)}>
          {classic ? <SelectBar count={selected.length} onCancel={() => setSelected(null)} onDelete={delSelected} /> : <DeleteBar count={selected.length} onDelete={delSelected} />}
        </Animated.View>
      ) : day || allList ? (
        <Enter key="compose" duration={160} layer={false}>
          <View ref={compose} {...({ dataSet: { compose: planDay ? "plan" : "now" } } as object)}>
            <Reworded words={editing ? null : planWords}>
              <LiveComposer draft={draft} onSend={send} tags={recentTags} autoTags={vs.current ? filter.tags.slice(0, 1) : filter.tags} autoStatus={filter.statuses.length === 1 && filter.statuses[0] !== "none" ? (filter.statuses[0] as Status) : undefined} autoStar={filter.star} editing={!!editing} onCancelEdit={cancelEdit} onUndo={undoBelow && s.undo ? () => back() : undefined} attach={att} />
            </Reworded>
          </View>
        </Enter>
      ) : null}
      </View>
    </Screen>
  )
}

type Draft = { get: () => string; set: (s: string) => void; subscribe: (f: () => void) => () => void }
/** the writing box's words, held outside React state: the page reads them when it sends, only LiveComposer draws them */
function useDraft(): Draft {
  const [d] = useState<Draft>(() => {
    let text = ""
    const subs = new Set<() => void>()
    return {
      get: () => text,
      set: (s) => { if (s === text) return; text = s; subs.forEach((f) => f()) },
      subscribe: (f) => { subs.add(f); return () => { subs.delete(f) } },
    }
  })
  return d
}

/** the writing box with its words. They are saved a moment after the last letter, not on every letter (a storage write
 *  per key slowed typing on the phones); what is still waiting is written at once when the app goes to the background,
 *  the page closes or the box goes (EV0-111) */
function LiveComposer({ draft, ...rest }: { draft: Draft } & Omit<ComponentProps<typeof Composer>, "value" | "onChange">) {
  const value = useSyncExternalStore(draft.subscribe, draft.get, draft.get)
  const unsaved = useRef<string | null | undefined>(undefined)
  const flush = useRef(() => { if (unsaved.current !== undefined) prefs.set("draft", unsaved.current); unsaved.current = undefined }).current
  const was = useRef(value)
  useEffect(() => {
    if (rest.editing) return flush() // editing a note: the draft it set aside stays as it was
    if (value === was.current) return // nothing typed since the box came (the saved draft may still be on its way)
    was.current = value
    unsaved.current = value || null
    const t = setTimeout(flush, 400)
    return () => clearTimeout(t)
  }, [value, rest.editing, flush])
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => { if (st !== "active") flush() })
    if (web) window.addEventListener("pagehide", flush)
    return () => { sub.remove(); if (web) window.removeEventListener("pagehide", flush); flush() }
  }, [flush])
  return <Composer value={value} onChange={draft.set} {...rest} />
}

/** the search words' line; Classic: a glass field */
function Field({ children }: { children: ReactNode }) {
  const th = useTheme()
  if (th.classic) return <Panel radius={24} style={{ height: 48, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 12 }}>{children}</Panel>
  return <View style={{ height: 46, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1.5, borderBottomColor: th.ink }}>{children}</View>
}

/** search takes the whole page: the words on a line at the top, then the results with only the match in ink */
function SearchPanel({ q, setQ, results, onPick, onClose, textW, within, placeholder, children }: { q: string; setQ: (s: string) => void; results: Note[]; onPick: (n: Note) => void; onClose: () => void; textW?: number; /** the filter narrows the search too: "in Trading" */ within?: string
  placeholder?: string; /** in place of the list of notes (the Files tab: its tiles) */ children?: ReactNode }) {
  const { t, lang } = useT()
  const th = useTheme()
  const { phone, aside } = useDims()
  const top = useSafeAreaInsets().top
  const [area, setArea] = useState(0)
  const [used, setUsed] = useState(0)
  const on = q.trim() !== ""
  const cl = th.classic, field = useOnBox() // Classic: the words are typed on a box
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
      <View style={{ paddingTop: top + (cl ? (phone ? 8 : 17) : phone ? 4 : 16), paddingHorizontal: cl ? (phone ? 12 : 18) : EDGE }}>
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
        {children ? null : phone ? <Backdrop place="corner" shown={area > 300 && used < area - 170} /> : aside && <Backdrop place="aside" />}
        <ScrollView {...({ dataSet: { scroller: "1" } } as object)} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: cl ? (phone ? 12 : 18) : EDGE, paddingBottom: 30 }}>
          {children ? <View style={{ paddingTop: cl ? 14 : 20 }}>{children}</View> : <View onLayout={(e) => setUsed(e.nativeEvent.layout.height)} style={[{ paddingTop: cl ? 14 : 30 }, textW && !cl ? { maxWidth: textW } : null]}>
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

/** Classic's select bar: "3 selected" · Cancel · Delete */
function SelectBar({ count, onCancel, onDelete }: { count: number; onCancel: () => void; onDelete: () => void }) {
  const bottom = useSafeAreaInsets().bottom
  const { phone } = useDims()
  const { t, font } = useT()
  const { panel } = useTheme().classic!
  const can = count > 0, H = phone ? 38 : 44
  return (
    <View style={{ paddingHorizontal: phone ? 14 : 18, paddingTop: phone ? 6 : 8, paddingBottom: phone ? bottom + 8 : Math.max(bottom, 10) + 16 }}>
      <Panel radius={phone ? 24 : 29} style={{ height: phone ? 48 : 58, flexDirection: "row", alignItems: "center", paddingLeft: 22, paddingRight: phone ? 5 : 7 }}>
        <Text numberOfLines={1} style={font(500, 14, { color: can ? panel.ink : panel.sub, flex: 1 })}>{can ? t.selected(count) : t.selectThoughts}</Text>
        <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel={t.cancelSelection} hitSlop={8} style={({ pressed }) => [{ paddingHorizontal: 14, height: H, justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(500, 14, { color: panel.sub })}>{t.cancel}</Text>
        </Pressable>
        <Pressable onPress={() => can && onDelete()} accessibilityRole="button" accessibilityLabel={t.deleteN(count)} accessibilityState={{ disabled: !can }} hitSlop={6}
          style={({ pressed }) => [{ height: H, paddingHorizontal: 20, borderRadius: H / 2, backgroundColor: panel.ink, justifyContent: "center", opacity: can ? 1 : 0.3, transform: [{ scale: pressed && can ? 0.95 : 1 }] }, NO_RING]}>
          <Text style={font(600, 14, { color: panel.bg })}>{t.delete}</Text>
        </Pressable>
      </Panel>
    </View>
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
