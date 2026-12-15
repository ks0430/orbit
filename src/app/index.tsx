/** Timeline: Day (List / Sessions / Chat), Week, Month. Swipe left / right for the next / previous day, week or month. */
import * as Clipboard from "expo-clipboard"
import { router, useLocalSearchParams } from "expo-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Animated, { Easing, FadeIn, FadeInLeft, FadeInRight, FadeOut, runOnJS } from "react-native-reanimated"
import { prefs } from "../lib/prefs"
import { useStore } from "../lib/store"
import {
  addDays, addTag, dayKey, hhmm, live, MONTHS, MONTHS_LONG, notesOnDay, parseDayKey, parseTags, rangeLabel, removeTag, sessions as toSessions,
  sortNotes, startOfDay, stripTrailingTags, tagCounts, toggleGroup, week, WEEKDAYS, type Note,
} from "../lib/notes"
import type { OrbSpec } from "../ui/Background"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { Composer } from "../ui/Composer"
import { DayChat, DayList, DaySessions, useDaySessionOpen, type RowHandlers } from "../ui/DayViews"
import { Glass } from "../ui/Glass"
import { Header, RoundButton, Segmented, TitleBlock } from "../ui/Header"
import { Icon } from "../ui/Icon"
import { Screen } from "../ui/Screen"
import { Divider, Sheet, SheetAction, SheetTitle } from "../ui/Sheet"
import { useToast } from "../ui/Toast"
import { C, cjk, inter, T } from "../ui/theme"
import { MonthView, WeekView } from "../ui/ZoomViews"

type Scope = "day" | "week" | "month"
type DayView = "list" | "sessions" | "chat"

const ORBS: Record<string, OrbSpec[]> = {
  list: [{ left: -90, top: 240, size: 280 }, { dark: true, right: -70, top: 470, size: 240 }],
  sessions: [{ dark: true, right: -80, top: 220, size: 260 }, { left: -60, top: 560, size: 220 }],
  chat: [{ dark: true, left: -70, top: 430, size: 230 }, { right: -80, top: 200, size: 240 }],
  week: [{ left: -90, top: 160, size: 260 }],
  month: [{ dark: true, right: -90, top: 560, size: 260 }],
}

export default function Timeline() {
  const s = useStore()
  const toast = useToast()
  const params = useLocalSearchParams<{ date?: string; view?: string; scope?: string; session?: string }>()
  const today = startOfDay(Date.now())
  const [date, setDate] = useState(() => (params.date && parseDayKey(params.date)) || today)
  const [scope, setScope] = useState<Scope>((["day", "week", "month"].includes(params.scope ?? "") ? params.scope : "day") as Scope)
  const [view, setView] = useState<DayView>((["list", "sessions", "chat"].includes(params.view ?? "") ? params.view : "list") as DayView)
  const [dir, setDir] = useState(0)
  const [wantSession, setWantSession] = useState<string | null>(params.session ?? null)
  const [draft, setDraft] = useState("")
  const [editing, setEditing] = useState<Note | null>(null)
  const [sheet, setSheet] = useState<Note | null>(null)
  const [quickFor, setQuickFor] = useState<string | null>(null)
  const [search, setSearch] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[] | null>(null) // select mode (bulk delete): null = off
  const scroll = useRef<ScrollViewInstance>(null)
  const justSent = useRef(false)
  const pinUntil = useRef(0) // sessions view: keep the bottom pinned while the new row grows

  // the draft survives closing the app
  useEffect(() => { prefs.get("draft").then((d) => d && setDraft(d)) }, [])
  useEffect(() => { if (!editing) prefs.set("draft", draft || null) }, [draft, editing])
  useEffect(() => { prefs.get("dayView").then((v) => !params.view && v && setView(v as DayView)) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // leaving the day / view / scope (or opening search) ends select mode; Esc cancels it on web
  useEffect(() => setSelected(null), [date, view, scope, search != null])
  useEffect(() => {
    if (Platform.OS !== "web" || !selected) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selected != null]) // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => sortNotes(live(s.notes)), [s.notes])
  const dayNotes = useMemo(() => notesOnDay(all, date), [all, date])
  const daySessions = useMemo(() => toSessions(dayNotes), [dayNotes])
  const [open, setOpen] = useDaySessionOpen(daySessions, wantSession)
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
  const send = () => {
    const body = draft.trim()
    if (!body) return
    if (editing) {
      const before = editing
      s.edit(editing.id, body)
      setEditing(null)
      setDraft("")
      prefs.get("draftBeforeEdit").then((d) => { setDraft(d ?? ""); prefs.set("draftBeforeEdit", null) })
      toast("Note edited", () => s.restore(before))
      return
    }
    s.add(body)
    setDraft("")
    if (scope !== "day" || dayKey(date) !== dayKey(today)) {
      setScope("day")
      setDate(today)
    }
    if (view === "sessions") pinUntil.current = Date.now() + 600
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
    toast("Note deleted", undo)
  }
  const startSelect = (n: Note) => {
    setSheet(null)
    setQuickFor(null)
    setSelected([n.id])
  }
  const delSelected = () => {
    if (!selected?.length) return
    const undo = s.removeMany(selected)
    toast(`Deleted ${selected.length}`, undo)
    setSelected(null)
  }
  const selSet = useMemo(() => (selected ? new Set(selected) : null), [selected])
  const toggleTag = (n: Note, tag: string) => {
    const has = parseTags(n.body).some((t) => t.toLowerCase() === tag.toLowerCase())
    s.edit(n.id, has ? removeTag(n.body, tag) : addTag(n.body, tag))
  }
  const h: RowHandlers = {
    onLongPress: (n) => setSheet(n),
    onSwipe: (n) => setQuickFor((q) => (q === n.id ? null : n.id)),
    quickFor,
    quickTags: topTags,
    onQuickTag: (n, t) => { toggleTag(n, t); setQuickFor(null) },
    lastAdded: s.lastAdded,
    selected: selSet,
    onToggle: (n) => setSelected((x) => (x ? toggleGroup(x, [n.id]) : x)),
    onToggleSession: (ss) => setSelected((x) => (x ? toggleGroup(x, ss.notes.map((n) => n.id)) : x)),
  }

  // ---- titles ----
  const d = new Date(date)
  let small = "", big = ""
  if (scope === "day") {
    small = dayKey(date) === dayKey(today) ? `Today · ${WEEKDAYS[d.getDay()]}` : WEEKDAYS[d.getDay()]
    big = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  } else if (scope === "week") {
    small = dayKey(date) === dayKey(today) ? "This week" : "Week"
    big = rangeLabel(addDays(date, -6), date)
  } else {
    small = String(d.getFullYear())
    big = MONTHS_LONG[d.getMonth()]
  }
  const empty = dayKey(date) === dayKey(today) ? "Nothing yet today. Write a thought below." : "No thoughts on this day."
  const orbs = ORBS[scope === "day" ? view : scope]

  const setDayView = (v: DayView) => { setView(v); prefs.set("dayView", v) }
  const q = search?.trim().toLowerCase() ?? ""
  const results = q ? all.filter((n) => n.body.toLowerCase().includes(q)).reverse().slice(0, 60) : []

  return (
    <Screen orbs={orbs}>
      <Header section="TIMELINE" right={<RoundButton icon={search == null ? "search" : "close"} label={search == null ? "Search" : "Close search"} onPress={() => setSearch(search == null ? "" : null)} />} />

      {search != null ? (
        <SearchPanel q={search} setQ={setSearch} results={results} onPick={(n) => { setSearch(null); setScope("day"); setDate(startOfDay(n.created)); setView("list") }} />
      ) : (
        <>
          <TitleBlock small={small} big={big} onPressSmall={() => { setDir(1); setDate(today) }} />
          <View style={{ paddingHorizontal: 22, marginTop: 8, flexDirection: "row", alignItems: "center", gap: 10 }}>
            {scope === "day" ? (
              <>
                <Segmented value={view} onChange={setDayView} items={[{ key: "list", label: "List" }, { key: "sessions", label: "Sessions" }, { key: "chat", label: "Chat" }]} />
                <Pressable onPress={() => setScope("week")} accessibilityLabel="Week and month" hitSlop={6}>
                  <Glass radius={17} style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="zoom" size={14} color={C.sub} />
                  </Glass>
                </Pressable>
              </>
            ) : (
              <Segmented value={scope} onChange={(k) => { setScope(k); if (k === "month" || k === "week") setDate((x) => (x > today ? today : x)) }}
                items={[{ key: "day", label: "Day" }, { key: "week", label: "Week" }, { key: "month", label: "Month" }]} />
            )}
          </View>

          <GestureDetector gesture={swipe} touchAction="pan-y">
            <View style={{ flex: 1 }}>
              <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 26, paddingBottom: 24, flexGrow: 1 }}
                keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
                onContentSizeChange={() => {
                  if (scope !== "day" || dayKey(date) !== dayKey(today)) return
                  // after sending: one smooth scroll; otherwise (first load, day switch) jump straight to the newest
                  if (Date.now() < pinUntil.current) return scroll.current?.scrollToEnd({ animated: false })
                  scroll.current?.scrollToEnd({ animated: justSent.current })
                  justSent.current = false
                }}>
                <Animated.View key={`${scope}-${dayKey(date)}-${view}`} entering={dir > 0 ? FadeInRight.duration(260).easing(Easing.out(Easing.cubic)) : dir < 0 ? FadeInLeft.duration(260).easing(Easing.out(Easing.cubic)) : FadeIn.duration(160)}>
                  {scope === "day" && view === "list" && <DayList notes={dayNotes} sessions={daySessions} h={h} empty={empty} />}
                  {scope === "day" && view === "sessions" && <DaySessions sessions={daySessions} h={h} open={open} setOpen={setOpen} empty={empty} />}
                  {scope === "day" && view === "chat" && <DayChat sessions={daySessions} h={h} empty={empty} />}
                  {scope === "week" && (
                    <WeekView days={week(all, date)} today={today}
                      onDay={(day) => { setDir(0); setScope("day"); setDate(day); setView("list") }}
                      onDot={(day, ss) => { setDir(0); setScope("day"); setDate(day); setView("sessions"); setWantSession(ss.id) }} />
                  )}
                  {scope === "month" && <MonthView notes={all} month={date} today={today} onDay={(day) => { setDir(0); setScope("day"); setDate(day); setView("list") }} />}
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
          <Composer value={draft} onChange={setDraft} onSend={send} tags={recentTags} editing={!!editing} onCancelEdit={cancelEdit} />
        </Animated.View>
      ))}
      {(scope === "month" || search != null) && <View style={{ height: 30 }} />}

      <NoteSheet note={sheet} onClose={() => setSheet(null)} recent={recentTags}
        onEdit={startEdit} onDelete={del} onSelect={startSelect}
        onCopy={(n) => { Clipboard.setStringAsync(n.body); setSheet(null); toast("Copied") }}
        onToggleTag={(n, t) => { toggleTag(n, t); setSheet((x) => (x ? { ...x, body: parseTags(x.body).some((y) => y.toLowerCase() === t.toLowerCase()) ? removeTag(x.body, t) : addTag(x.body, t) } : x)) }} />
    </Screen>
  )
}

function SearchPanel({ q, setQ, results, onPick }: { q: string; setQ: (s: string) => void; results: Note[]; onPick: (n: Note) => void }) {
  return (
    <View style={{ flex: 1, paddingHorizontal: 18, marginTop: 22 }}>
      <Glass radius={24} style={{ height: 48, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Icon name="search" size={15} color={C.sub} />
        <TextInput autoFocus value={q} onChangeText={setQ} placeholder="Search thoughts" placeholderTextColor={C.faint}
          style={[cjk(300, 15, { color: C.text }), { flex: 1, outlineStyle: "none" } as any]} />
      </Glass>
      <ScrollView style={{ flex: 1, marginTop: 14 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 30 }}>
        {q.trim() !== "" && (
          <Glass radius={26} style={{ paddingHorizontal: 20, paddingVertical: 6 }}>
            {results.length === 0 && <Text style={cjk(300, 14, { color: C.sub, paddingVertical: 14 })}>Nothing found</Text>}
            {results.map((n, i) => {
              const d = new Date(n.created)
              return (
                <Pressable key={n.id} onPress={() => onPick(n)} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: "rgba(255,255,255,0.7)" }}>
                  <Text style={T.time}>{`${d.getDate()} ${MONTHS[d.getMonth()]} · ${hhmm(n.created)}`}</Text>
                  <Text numberOfLines={2} style={cjk(400, 14.5, { color: C.text, marginTop: 3, lineHeight: 21 })}>{n.body}</Text>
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
  const can = count > 0
  return (
    <View style={{ paddingHorizontal: 18, paddingBottom: Math.max(bottom, 10) + 16, paddingTop: 8 }}>
      <Glass radius={29} style={{ height: 58, flexDirection: "row", alignItems: "center", paddingLeft: 22, paddingRight: 7 }}>
        <Text style={inter(500, 14, { color: can ? C.text : C.sub, flex: 1 })}>{can ? `${count} selected` : "Select thoughts"}</Text>
        <Pressable onPress={onCancel} accessibilityLabel="Cancel selection" hitSlop={8} style={{ paddingHorizontal: 14, height: 44, justifyContent: "center" }}>
          <Text style={inter(500, 14, { color: C.sub })}>Cancel</Text>
        </Pressable>
        <Pressable onPress={() => can && onDelete()} accessibilityLabel={`Delete ${count}`} accessibilityState={{ disabled: !can }} hitSlop={6}
          style={({ pressed }) => ({ height: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: C.ink, justifyContent: "center", opacity: can ? 1 : 0.3, transform: [{ scale: pressed && can ? 0.95 : 1 }] })}>
          <Text style={inter(600, 14, { color: "#fff" })}>Delete</Text>
        </Pressable>
      </Glass>
    </View>
  )
}

function NoteSheet({ note, onClose, recent, onEdit, onDelete, onSelect, onCopy, onToggleTag }: {
  note: Note | null; onClose: () => void; recent: string[]
  onEdit: (n: Note) => void; onSelect: (n: Note) => void; onDelete: (n: Note) => void; onCopy: (n: Note) => void; onToggleTag: (n: Note, t: string) => void
}) {
  const [newTag, setNewTag] = useState("")
  if (!note) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const has = parseTags(note.body).map((t) => t.toLowerCase())
  const d = new Date(note.created)
  const shown = [...new Set([...parseTags(note.body), ...recent])].slice(0, 10)
  const addNew = () => {
    const t = newTag.trim().replace(/^#/, "").replace(/\s+/g, "")
    if (t) onToggleTag(note, t)
    setNewTag("")
  }
  return (
    <Sheet open onClose={onClose}>
      <SheetTitle>{`${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]} · ${hhmm(note.created)}`}</SheetTitle>
      <Text numberOfLines={3} style={cjk(400, 14.5, { color: C.text, marginHorizontal: 6, marginBottom: 10, lineHeight: 21 })}>{stripTrailingTags(note.body)}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginHorizontal: 2, marginBottom: 8 }}>
        {shown.map((t) => {
          const on = has.includes(t.toLowerCase())
          return (
            <Pressable key={t} onPress={() => onToggleTag(note, t)} accessibilityState={{ selected: on }}>
              <Glass dark={on} radius={14} style={{ paddingVertical: 6, paddingHorizontal: 12 }}>
                <Text style={cjk(500, 12, { color: on ? "#fff" : C.text })}>{on ? "✓ " : ""}{t}</Text>
              </Glass>
            </Pressable>
          )
        })}
        <Glass radius={14} style={{ paddingHorizontal: 10, flexDirection: "row", alignItems: "center", height: 30, minWidth: 110 }}>
          <Text style={inter(500, 12, { color: C.sub })}>#</Text>
          <TextInput value={newTag} onChangeText={setNewTag} onSubmitEditing={addNew} placeholder="new tag" placeholderTextColor={C.faint} returnKeyType="done"
            style={[cjk(400, 12, { color: C.text }), { width: 80, marginLeft: 2, outlineStyle: "none", paddingVertical: 0 } as any]} />
        </Glass>
      </View>
      <Divider />
      <SheetAction label="Edit" onPress={() => onEdit(note)} />
      <SheetAction label="Copy" onPress={() => onCopy(note)} />
      <SheetAction label="Select" onPress={() => onSelect(note)} />
      <SheetAction label="Delete" danger onPress={() => onDelete(note)} />
    </Sheet>
  )
}
