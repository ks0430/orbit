/** one chat (EV0-142): every note it shows, across the days, as bubbles at the right, a quiet time
 *  in the middle above those written close together (EV0-145), and the reminders that are due as messages from the chat at the left. It opens at the newest
 *  and draws more as the reader comes near the top, without a jump. Writing, editing, a note's options, select mode, files
 *  and undo are the notes page's own (ui/useNotePage, ui/Draft, ui/DayViews: Said).
 *  The folder in the header shows the chat's files in place of the messages (EV0-155, ui/chats/ChatFiles): those stay
 *  where they are behind them, with the place and the draft. Which files is in the page's parameters (`?files=`). */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from "react"
import { router, useLocalSearchParams, useNavigation, usePathname } from "expo-router"
import { BackHandler, Keyboard, Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native"
import Animated, { FadeIn, FadeOut, LayoutAnimationConfig } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { onItsDay } from "../../lib/alerts"
import { chatGives, dayIndex, dayTime, fillFrom, inChat, lastPart, messages, newer, older, ownTag, partAt, plannedFor, saidAt, showsLine, timeOver, timesOf, withTimes, type Chat, type ChatItem, type Part } from "../../lib/chats"
import { calendarPath } from "../../lib/chatsPref"
import { tidyDraft } from "../../lib/compose"
import { ALL_FILES, type ChatFilter } from "../../lib/gallery"
import { dates } from "../../lib/i18n"
import { Reworded, useT } from "../../lib/lang"
import { addDays, anyTime, dayKey, firstLine, hhmm, shownAt, startOfDay, withAutoTags, type Note, type Status } from "../../lib/notes"
import { CHAT_FILES_KEYS, decodeChatFiles, encodeChatFiles, pageQuery, readQuery } from "../../lib/pageUrl"
import { planAt, type Plan } from "../../lib/plan"
import { prefs } from "../../lib/prefs"
import { useStore } from "../../lib/store"
import { alpha, type Tone } from "../../lib/themes"
import { useViews } from "../../lib/viewState"
import { dropLayers, openPage, sayParams, stepBack, steps, useBackCloses, useTakesBack, whenStill } from "../../lib/webHistory"
import { useAttachments } from "../Attach"
import { Calendar } from "../Calendar"
import { useDims } from "../compact"
import { OUT, Said, Selectable, SlideIn, type RowHandlers } from "../DayViews"
import { LiveComposer, useDraft } from "../Draft"
import { Bubble, Glass, Panel } from "../Glass"
import { askLinks } from "../Files"
import type { FilesHandle } from "../FilesView"
import { Icon, type IconName } from "../Icon"
import { PickMenu } from "../Menu"
import { SwipeRow, Words } from "../NoteRow"
import { tip, TrayStrip } from "../NoteTray"
import { PlanSheet } from "../PlanSheet"
import { searchNotes, SearchPanel } from "../SearchPanel"
import { DeleteBar, SelectBar } from "../SelectBars"
import { Drop, Popover } from "../Sheet"
import { useTheme } from "../ThemeProvider"
import { useToast } from "../Toast"
import { cjk, inter, NO_RING } from "../theme"
import { NoteSheets, useNotePage } from "../useNotePage"
import { useWords } from "../ViewSheets"
import { afterMenu, useChatItems } from "./actions"
import { ChatFiles, pressedState } from "./ChatFiles"
import { ChatPicture } from "./ChatPicture"
import { useChats } from "./ChatsData"
import { RoundButton } from "./ChatList"
import { softOf, WIDE_BOX } from "./tones"

const web = Platform.OS === "web"
const node = (s: ScrollViewInstance | null) => (web ? (((s as any)?.getScrollableNode?.() ?? null) as HTMLElement | null) : null)
/** more is drawn this far before the end of what is there */
const NEAR = 900
/** the chat is landing (the rows measure, the pictures' places come): the landing is repeated for so long */
const LAND = 700
/** how much above a message is in sight when a day or a search hit leads to it: its time too, unless that is far up */
const upTo = (line: number, h: number) => (line + 12 <= h * 0.6 ? line + 12 : 0)
const MINE = { borderBottomRightRadius: 5 }, THEIRS = { borderBottomLeftRadius: 5 }

export function ChatPane({ chat, width, onBack, onEdit }: { chat: Chat; /** how wide the chat is */ width: number; /** phones: back to the list */ onBack?: () => void; onEdit: () => void }) {
  const { sorted, now, recent, want, wanted } = useChats()
  const s = useStore()
  const vs = useViews()
  const toast = useToast()
  const words = useWords()
  const { t, lang } = useT()
  const th = useTheme()
  const { w: winW, h: winH, phone } = useDims()
  const top = useSafeAreaInsets().top
  const pad = phone ? 14 : winW >= WIDE_BOX ? 36 : 24
  const max = phone ? Math.round((width - 2 * pad) * 0.84) : Math.round(Math.min((width - 2 * pad) * 0.74, width - 2 * pad - 200)) // a bubble's width
  const today = startOfDay(now)

  const notes = useMemo(() => sorted.filter(inChat(chat.filter)), [sorted, chat.filter])
  const items = useMemo(() => messages(notes, chat.filter, now), [notes, chat.filter, now])

  // ---- what is drawn of it ----
  const times = useMemo(() => timesOf(items), [items])
  const upFrom = (end: number, px: number) => fillFrom(items, times, end, px, max - 28)
  /** the newest messages that fill the window; the others of the last PAGE come right after they are on the screen */
  const newest = (): Part => ({ from: upFrom(items.length, winH), to: null })
  const [part, setPart] = useState<Part>(newest)
  const drawn = useMemo(() => withTimes(items, times, part.from, part.to ?? items.length), [items, times, part])
  const scroll = useRef<ScrollViewInstance>(null)
  const at = useRef({ y: 0, h: 0, all: 0 })
  const seen = useRef({ h: 0, all: 0 }) // the sizes at the last scroll event
  const bottom = useRef(true) // the reader is at the newest: what comes stays in sight
  const landUntil = useRef(Date.now() + LAND) // 0 = the reader has done something
  const target = useRef<string | null>(null) // the message to land on; null = the newest
  const over = useRef("") // the time it stands under
  const hold = useRef<number | null>(null) // web: how long the page was when older ones were drawn above
  const stood = useRef(0) // web: where it was put last; further up = the reader scrolled, by the bar too
  const filled = useRef(0) // when the last step of the filling was drawn
  const acted = () => landUntil.current === 0, stepped = () => Date.now() - filled.current < 300
  const growing = useRef(false)
  const justSent = useRef(false)
  const ys = useRef(new Map<string, number>()) // apps: where each message stands
  const [away, setAway] = useState(false) // far from the newest: a button leads back
  const [flash, setFlash] = useState<{ id: string; at: number } | null>(null)
  const [seek, setSeek] = useState(0)
  useEffect(() => { if (!flash) return; const k = setTimeout(() => setFlash(null), 2600); return () => clearTimeout(k) }, [flash])

  const land = () => {
    const key = target.current, sc = node(scroll.current)
    if (!key) {
      scroll.current?.scrollToEnd({ animated: false })
      if (sc) stood.current = sc.scrollTop
      return
    }
    if (sc) {
      const el = sc.querySelector<HTMLElement>(`[data-msg="${key.replace(/["\\]/g, "")}"]`)
      if (!el) return
      const r = el.getBoundingClientRect(), box = sc.getBoundingClientRect()
      const line = sc.querySelector(`[data-msgtime="${over.current.replace(/["\\]/g, "")}"]`)?.getBoundingClientRect().top
      sc.scrollTop += r.top - box.top - Math.max(16, Math.min(140, (box.height - r.height) / 3), upTo(line == null ? 0 : r.top - line, box.height))
    } else {
      const y = ys.current.get(key)
      if (y != null) scroll.current?.scrollTo({ y: Math.max(0, y - Math.max(100, upTo(y - (ys.current.get(over.current) ?? y), at.current.h))), animated: false })
    }
  }
  /** web, while the chat lands and fills: has the reader scrolled up (the bar sends no wheel, touch or key)? Then they are
   *  not led back to the newest */
  const strays = (el: HTMLElement) => {
    const left = el.scrollHeight - el.scrollTop - el.clientHeight
    if (left <= 1) stood.current = el.scrollTop // the page may have become shorter
    if (target.current || !(Date.now() < landUntil.current || stepped())) return
    if (left > 48 && (acted() || el.scrollTop < stood.current - 1)) { landUntil.current = 0; bottom.current = false }
  }
  useLayoutEffect(() => {
    const el = node(scroll.current)
    if (!el) return
    el.style.setProperty("overflow-anchor", "none") // the place is kept by hand below, in every browser alike
    // a font that arrives makes the messages longer: landed again before that frame is on the screen
    const size = new ResizeObserver(() => {
      strays(el)
      if (Date.now() < landUntil.current || (bottom.current && !acted() && stepped())) land()
    })
    if (el.firstElementChild) size.observe(el.firstElementChild)
    return () => size.disconnect()
  }, [])
  useLayoutEffect(() => {
    growing.current = false
    const all = hold.current, el = node(scroll.current)
    hold.current = null
    if (all == null || !el) return
    const left = all - el.scrollTop - el.clientHeight
    if (acted() && left > 48) bottom.current = false
    if (bottom.current && (!acted() || left <= 1)) el.scrollTop = el.scrollHeight
    else el.scrollTop += el.scrollHeight - all
    at.current.y = stood.current = el.scrollTop
  }, [part])
  useLayoutEffect(() => {
    landUntil.current = Date.now() + LAND
    land()
    const raf = requestAnimationFrame(land)
    return () => cancelAnimationFrame(raf)
  }, [seek])
  // web: the landing ends as soon as the reader does something
  useEffect(() => {
    if (!web) return
    const stop = () => { landUntil.current = 0 }
    const on = ["wheel", "touchmove", "keydown"] as const
    for (const e of on) window.addEventListener(e, stop, { passive: true, capture: true })
    return () => { for (const e of on) window.removeEventListener(e, stop, { capture: true }) }
  }, [])
  const draw = (next: Part, up: boolean) => {
    if (growing.current || next === part) return
    growing.current = true
    const el = node(scroll.current)
    if (up && el) { strays(el); hold.current = el.scrollHeight }
    setPart(next)
  }
  // the newest screenful is there: the rest of the last PAGE above it, a little in each frame (not when a search hit or a
  // day was gone to: what is around it is drawn at once). Once the reader scrolls or writes, only as far as they come near the
  // top: moving the page by hand would end a flick
  const last = lastPart(items.length).from
  const filling = () => part.to == null && !target.current && part.from > last
  const step = useRef(() => {})
  step.current = () => {
    if (!filling() || (acted() && at.current.y >= NEAR)) return
    filled.current = Date.now()
    draw({ from: Math.max(last, upFrom(part.from, winH / 3)), to: null }, true)
  }
  useEffect(() => {
    if (!filling()) return
    let k: ReturnType<typeof setTimeout> | undefined
    const raf = requestAnimationFrame(() => { k = setTimeout(() => step.current()) }) // after this frame is on the screen, and any touch
    return () => { cancelAnimationFrame(raf); clearTimeout(k) }
  }, [part, last]) // eslint-disable-line react-hooks/exhaustive-deps
  // one call for the pictures of them all, not one for each step
  useEffect(() => { if (filling()) askLinks(items.slice(last).flatMap((x) => (x.k === "note" ? [x.note] : []))) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const grow = (up: boolean) => {
    if (up && filling()) step.current()
    else draw(up ? older(part) : newer(part, items.length), up)
  }
  const toNewest = () => {
    target.current = null
    bottom.current = true
    setPart(part.to == null ? lastPart(items.length) : newest())
    setSeek((k) => k + 1)
  }
  /** to a message: it is drawn with those around it, in sight, and tinted for a moment */
  const jump = (i: number, tint = true) => {
    const x = items[i]
    if (!x) return
    target.current = x.key
    over.current = `time:${items[timeOver(times, i)].key}`
    bottom.current = false
    setPart(partAt(i, items.length))
    if (tint && x.k === "note") setFlash({ id: x.note.id, at: Date.now() })
    setSeek((k) => k + 1)
  }
  const jumpTo = (id: string) => jump(items.findIndex((x) => x.key === id))
  // a note asked for from elsewhere: a search hit, a reminder (then its message, while it is due)
  useEffect(() => {
    if (!want || want.chat !== chat.id) return
    wanted()
    const due = items.findIndex((x) => x.key === `due:${want.note}`)
    if (due >= 0) jump(due)
    else jumpTo(want.note)
  }, [want]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- writing ----
  const slot = chat.me ? "draft" : `chat:${chat.id}` // "Me" shares the calendar's: both take any note
  const draft = useDraft()
  const att = useAttachments()
  useEffect(() => { prefs.get(slot).then((d) => d && !draft.get() && draft.set(d)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [plan, setPlan] = useState<Plan | null>(null)
  const [planFor, setPlanFor] = useState<Note | null>(null) // the reminder's sheet is open, for the note to come
  const [search, setSearch] = useState<string | null>(null) // in the messages, or in the files while those are shown
  const page = useNotePage({
    all: sorted, recent, draft, att, flash, searching: search != null, swipes: true,
    stays: inChat(chat.filter),
    onTrayShut: () => {},
  })
  const { h, editing, selected, setSelected } = page
  const send = (extra: string[] = [], more: { status?: Status; star?: boolean } = {}) => {
    const files = att.files(), text = draft.get()
    const body = withAutoTags(tidyDraft(text), editing ? [] : extra).trimStart()
    if (!text.trim() && !files.length) return
    if (editing) return page.saveEdit(body, files, more)
    const n = s.add(body, files, undefined, { ...more, ...(plan ? { plan } : {}) })
    att.clear()
    draft.set("")
    setPlan(null)
    if (!inChat(chat.filter)(n)) return toast(t.chats.inMe)
    if (part.to != null) return toNewest()
    justSent.current = true // one smooth scroll when the bubble is there
  }
  const gives = chatGives(chat.filter)
  const placeholder = useMemo(() => { const x = chat.me ? t.chats.messageMe : t.chats.message(chat.name); return { writePlaceholder: x, write: x } }, [chat.me, chat.name, t])
  const askPlan = () => {
    Keyboard.dismiss()
    const c = Date.now(), d = plan?.day ?? startOfDay(addDays(c, 1))
    setPlanFor({ id: "new", body: draft.get() || t.chats.reminder, created: c, updated: c, at: planAt(plan ?? { day: d }), alert: plan ? plan.alert : "day", ...(plan?.time != null ? { timed: true } : {}), ...(plan?.repeat ? { repeat: plan.repeat } : {}) })
  }

  // ---- a reminder's buttons ----
  const done = useCallback((n: Note) => {
    const next = s.setStatus(n.id, "done")
    toast(next ? t.plan.nextOn(dates.dayBar(lang, shownAt(next), false)) : t.alert.done, () => backRef.current())
  }, [s.setStatus, toast, t, lang])
  const backRef = useRef(() => {})
  backRef.current = () => page.back()
  const later = useCallback((n: Note) => toast(t.alert.movedTomorrow, s.toTomorrow(n.id)), [s.toTomorrow, toast, t])
  const findRef = useRef((_: string) => {})
  findRef.current = jumpTo
  const find = useCallback((n: Note) => findRef.current(n.id), [])

  // ---- its files ----
  const params = useLocalSearchParams(), asked = pageQuery(params, CHAT_FILES_KEYS)
  const files = useMemo(() => decodeChatFiles(params), [asked]) // eslint-disable-line react-hooks/exhaustive-deps
  const path = usePathname(), nav = useNavigation()
  /** the filter they were left with: there again when the folder is opened again in this chat */
  const kept = useRef<ChatFilter>(ALL_FILES)
  if (files) kept.current = files
  /** web: the step of the history that opened them (lib/webHistory: steps), so closing them goes back over it */
  const opened = useRef<number | null>(null)
  const filesPlace = useRef({ sig: "", y: 0, more: 0 }) // how far down they were, under which filter
  const openFiles = () => {
    setSelected(null)
    sayParams(encodeChatFiles(kept.current), true)
    whenStill(() => { opened.current = steps() })
  }
  const filterFiles = (f: ChatFilter) => sayParams(encodeChatFiles(f), false)
  const closeFiles = () => {
    setSearch(null)
    dropLayers()
    if (opened.current != null && opened.current === steps()) stepBack(1)
    opened.current = null
    sayParams(encodeChatFiles(null), false)
  }
  const showInChat = (n: Note) => {
    // beside the list the message is a step of its own: Back is the files again. On a phone Back then leaves the chat
    if (phone) closeFiles()
    else { setSearch(null); sayParams(encodeChatFiles(null), true) }
    jumpTo(n.id)
  }
  useTakesBack((p, query) => {
    const q = readQuery(query.toString())
    if (p !== path || !nav.isFocused() || pageQuery(q, CHAT_FILES_KEYS) === asked) return false
    opened.current = null
    setSearch(null)
    router.setParams(encodeChatFiles(decodeChatFiles(q)) as never)
    return true
  })
  const searching = useRef(false)
  searching.current = search != null
  const esc = useRef((): boolean => false)
  esc.current = () => {
    if (!files || !nav.isFocused()) return false
    if (search != null) setSearch(null)
    else closeFiles()
    return true
  }
  const withFiles = !!files
  useEffect(() => {
    if (!withFiles) return
    if (!web) {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => esc.current())
      return () => sub.remove()
    }
    // before anything that is open over them hears of it: then the key is that one's. In a field it is the field's, but for
    // the files' own search (the field keeps its keys to itself)
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || (!searching.current && /^(INPUT|TEXTAREA)$/.test((e.target as Element | null)?.tagName ?? "")) || document.querySelector("[aria-modal=true],[role=dialog]")) return
      esc.current()
    }
    window.addEventListener("keydown", key, true)
    return () => window.removeEventListener("keydown", key, true)
  }, [withFiles])
  // a file dropped on the page waits in the writing box: that has to be in sight
  const waiting = att.items.length, waited = useRef(waiting)
  useEffect(() => { if (waiting > waited.current && files) closeFiles(); waited.current = waiting }, [waiting]) // eslint-disable-line react-hooks/exhaustive-deps
  const nFiles = useMemo(() => (withFiles ? notes.reduce((k, n) => k + (n.files?.length ?? 0), 0) : 0), [withFiles, notes])

  // ---- search, the calendar, more ----
  useBackCloses(search != null && phone, () => setSearch(null))
  const q = search?.trim().toLowerCase() ?? ""
  const results = useMemo(() => (withFiles ? [] : searchNotes(notes, q)), [notes, q, withFiles])
  const [cal, setCal] = useState(false)
  const [menu, setMenu] = useState(false)
  const placeItems = useChatItems()
  const calNotes = useMemo(() => (cal ? notes.map((n) => ({ ...n, at: saidAt(n) })) : []), [cal, notes])
  const calendar = cal && <Calendar notes={calNotes} date={bottom.current ? today : startOfDay(items[Math.min(part.from, items.length - 1)]?.t ?? today)} today={today} span="month" onDay={(d) => { setCal(false); if (files) closeFiles(); jump(dayIndex(items, d), false) }} />
  const more: { key: string; label: string; icon: IconName; on: boolean; go: () => void }[] = [
    ...(chat.me ? [] : [
      { key: "edit", label: t.chats.editChat, icon: "edit" as const, on: false, go: onEdit },
    ]),
    ...placeItems(chat),
    { key: "calendar", label: t.chats.inCalendar, icon: "dates", on: false, go: () => { vs.pick(chat.me ? null : chat.id); openPage(chat.me ? calendarPath("day") : `/?saved=${encodeURIComponent(chat.id)}`) } },
    { key: "select", label: t.select, icon: "check", on: false, go: () => { if (files) closeFiles(); page.setTray(null); setSelected([]) } },
    ...(s.undo ? [{ key: "undo", label: t.undoLast, icon: "undo" as const, on: false, go: () => page.back() }] : []),
  ]

  const headIcon = (icon: IconName, label: string, hook: string, press: () => void, lit?: boolean) => (
    <Pressable {...tip(label)} {...({ dataSet: { chatbtn: hook } } as object)} onPress={() => { Keyboard.dismiss(); page.setTray(null); press() }} accessibilityRole="button" accessibilityLabel={label} {...(lit != null && pressedState(lit))} hitSlop={{ top: 8, bottom: 8 }}
      style={({ pressed }) => [{ width: winW < 375 ? 34 : 38, height: 36, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <View style={[{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" }, lit && { backgroundColor: th.ink }]}>
        <Icon name={icon} size={20} sw={1.7} color={lit ? (th.dark ? "#16191D" : "#FFFFFF") : th.ink} />
      </View>
    </Pressable>
  )
  const shows = showsLine(chat.filter, words)
  const classic = !!th.classic
  const filesPad = phone ? 14 : 24 // as the header's
  const own = ownTag(chat.filter)
  const spoken = drawn.length === 0
  const list = useMemo(() => drawn.map((x) => <Message key={x.key} x={x} chat={chat} h={h} max={max} own={own} today={today} lang={lang} onDone={done} onLater={later} onFind={find} keep={ys.current} />), [drawn, chat, h, max, own, today, lang, done, later, find])
  const planLabel = plan ? `${dates.dayBar(lang, plan.day, dayKey(plan.day) === dayKey(today))}${plan.time != null ? ` · ${hhmm(planAt(plan))}` : ""}` : null

  return (
    <View {...({ dataSet: { chat: chat.id } } as object)} style={{ flex: 1 }}>
      <View style={[{ flex: 1 }, search != null && (web ? ({ visibility: "hidden" } as any) : { opacity: 0 })]} aria-hidden={search != null}>
        {/* the picture, the name and what it shows; selecting: how many, and Cancel */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: top + (phone ? 12 : 14), paddingBottom: phone ? 12 : 14, paddingLeft: phone ? 8 : 24, paddingRight: phone ? 5 : 15, borderBottomWidth: 1, borderBottomColor: th.hair, minHeight: top + (phone ? 65 : 69) }}>
          {onBack && (
            <Pressable onPress={files ? closeFiles : onBack} accessibilityRole="button" accessibilityLabel={t.back} hitSlop={8} {...({ dataSet: { chatbtn: "back" } } as object)} style={({ pressed }) => [{ width: 32, height: 40, marginRight: -6, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Icon name="left" size={23} sw={1.7} color={th.ink} />
            </Pressable>
          )}
          {selected && !classic ? <>
            <Text style={cjk(600, 16.5, { color: th.ink, flex: 1 })}>{selected.length ? t.selected(selected.length) : t.selectThoughts}</Text>
            <Pressable onPress={() => setSelected(null)} accessibilityRole="button" accessibilityLabel={t.cancelSelection} hitSlop={12} style={({ pressed }) => [{ paddingRight: 10, opacity: pressed ? 0.5 : 1 }, NO_RING]}><Text style={cjk(400, 14.5, { color: th.sub })}>{t.cancel}</Text></Pressable>
          </> : <>
            <Pressable onPress={onEdit} disabled={chat.me} accessibilityRole={chat.me ? undefined : "button"} accessibilityLabel={chat.me ? undefined : `${chat.name}, ${t.chats.editChat}`} {...({ dataSet: { chatbtn: "head" } } as object)}
              style={({ pressed }) => [{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10, opacity: pressed ? 0.6 : 1 }, NO_RING]}>
              <ChatPicture chat={chat} size={38} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={cjk(600, 16.5, { color: th.ink, lineHeight: 22 })}>{chat.name}</Text>
                <Text numberOfLines={1} {...({ dataSet: { chatsub: "1" } } as object)} style={cjk(400, 12.5, { color: th.sub, marginTop: 1, lineHeight: 17 })}>{files ? t.gallery.nFiles(nFiles) : [shows, t.nNotes(notes.length)].filter(Boolean).join(" · ")}</Text>
              </View>
            </Pressable>
            <View style={{ flexDirection: "row" }}>
              {headIcon("search", t.chats.searchIn(chat.name), "search", () => setSearch(""))}
              {headIcon("folder", t.chats.files, "files", files ? closeFiles : openFiles, withFiles)}
              {headIcon("dates", t.chats.goTo, "calendar", () => setCal(true))}
              {headIcon("more", t.more, "more", () => setMenu(true))}
            </View>
          </>}
        </View>

        <View style={{ flex: 1 }}>
        {/* behind the files the messages and the writing box stay as they are */}
        <View style={[{ flex: 1 }, withFiles && (web ? ({ visibility: "hidden" } as any) : { opacity: 0 })]} pointerEvents={withFiles ? "none" : "auto"} aria-hidden={withFiles} importantForAccessibility={withFiles ? "no-hide-descendants" : "auto"}>
        <View ref={page.area} style={{ flex: 1 }} onLayout={(e) => {
          at.current.h = e.nativeEvent.layout.height
          if (bottom.current) requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: false })) // the writing box grew, the keyboard came
        }}>
          <ScrollView ref={scroll} {...({ dataSet: { scroller: "1", messages: String(items.length) } } as object)} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" scrollEventThrottle={32}
            contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end", paddingHorizontal: pad, paddingTop: 10, paddingBottom: th.surface === "glass" ? 24 : 12 }}
            {...(web ? null : { maintainVisibleContentPosition: { minIndexForVisible: 0 } })}
            onScrollBeginDrag={() => { landUntil.current = 0; if (filling()) bottom.current = false }}
            onScroll={(e) => {
              const { contentOffset: o, contentSize: c, layoutMeasurement: m } = e.nativeEvent
              at.current = { y: o.y, h: m.height, all: c.height }
              const left = c.height - o.y - m.height
              if (Date.now() >= landUntil.current) {
                // the box under it or the messages changed size (a note deleted, select mode over): the reader has not left the newest
                const sized = seen.current.h !== m.height || (seen.current.all !== c.height && !stepped())
                if (sized && bottom.current && part.to == null) { if (left > 1) scroll.current?.scrollToEnd({ animated: false }) }
                else if (!page.tray) bottom.current = left <= 48 && part.to == null
                if (o.y < NEAR) grow(true)
                else if (left < NEAR) grow(false)
              }
              seen.current = { h: m.height, all: c.height }
              const far = left > m.height * 1.2 || (part.to != null && left > 48)
              if (far !== away) setAway(far) // only as it crosses over, not on every event
            }}
            onContentSizeChange={(_w, all) => {
              at.current.all = all
              if (justSent.current) { justSent.current = false; bottom.current = true; return scroll.current?.scrollToEnd({ animated: true }) }
              const el = node(scroll.current)
              if (el) strays(el)
              if (Date.now() < landUntil.current) return land()
              if (bottom.current && !(web && acted() && stepped())) scroll.current?.scrollToEnd({ animated: false })
            }}>
            <LayoutAnimationConfig skipExiting>{list}</LayoutAnimationConfig>
            {spoken && <Text style={cjk(400, 14.5, { color: th.sub, textAlign: "center", marginBottom: 40, alignSelf: "center" })}>{t.chats.emptyChat}</Text>}
          </ScrollView>
          {away && !page.tray && !withFiles && (
            <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} style={{ position: "absolute", right: pad, bottom: 12, borderRadius: 18, backgroundColor: th.sheet, boxShadow: th.dark ? "0px 0px 0px 1px rgba(255,255,255,0.10), 0px 6px 18px rgba(0,0,0,0.4)" : "0px 4px 16px rgba(16,17,20,0.14)" }}>
              <RoundButton icon="down" label={t.chats.newest} onPress={toNewest} hook="newest" />
            </Animated.View>
          )}
          {!page.sheet && <TrayStrip at={page.pickedAt} h={h} top={page.popTop} style={{ right: pad, width: Math.min(width - 2 * pad, 600) }} />}
        </View>

        {selected ? (classic ? <SelectBar count={selected.length} onCancel={() => setSelected(null)} onDelete={page.delSelected} /> : <DeleteBar count={selected.length} onDelete={page.delSelected} />) : (
          <View {...({ dataSet: { compose: "chat" } } as object)}>
            <Reworded words={editing ? null : placeholder}>
              <LiveComposer slot={slot} draft={draft} onSend={send} tags={recent} autoTags={gives.tags} autoStatus={gives.status} autoStar={gives.star} editing={!!editing} onCancelEdit={page.cancelEdit} attach={att}
                look={!phone && winW >= WIDE_BOX ? "wide" : "line"} pad={pad} reminder={{ label: planLabel, open: askPlan, clear: () => setPlan(null) }} />
            </Reworded>
          </View>
        )}
        </View>
        {files && <FilesPage place={filesPlace} sig={asked}>{(ctl, start) => <ChatFiles ctl={ctl} start={start} notes={notes} shows={chat.filter.tags} today={today} width={width - 2 * filesPad} filter={files} onFilter={filterFiles} onNote={showInChat} />}</FilesPage>}
        </View>
      </View>

      {search != null && (
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}>
          <SearchPanel q={search} setQ={setSearch} results={results} placeholder={files ? t.gallery.search : t.chats.searchIn(chat.name)} plain pad={filesPad} textW={phone ? undefined : 720} onClose={() => setSearch(null)} onPick={(n) => { setSearch(null); jumpTo(n.id) }}>
            {files && <ChatFiles q={search} notes={notes} shows={chat.filter.tags} today={today} width={width - 2 * filesPad} filter={files} onFilter={filterFiles} onNote={showInChat} />}
          </SearchPanel>
        </View>
      )}
      {phone ? <Drop open={cal} onClose={() => setCal(false)} top={top + 65}>{calendar}</Drop>
        : <Popover open={cal} onClose={() => setCal(false)} width={336} pad={16} light origin="top right" at={{ top: top + 62, right: 50 }}>{calendar}</Popover>}
      <PickMenu open={menu} onClose={() => setMenu(false)} items={more} onPick={(k) => { const f = more.find((x) => x.key === k)?.go; if (f) afterMenu(f) }} right={14} width={232} />
      <NoteSheets page={page} all={sorted} notes={notes} today={today} />
      <PlanSheet note={planFor} today={today} notes={notes} onClose={() => setPlanFor(null)} onSave={(_n, p) => { setPlan(p); setPlanFor(null) }} onRemove={() => { setPlan(null); setPlanFor(null) }} />
    </View>
  )
}

/** the scroller of the chat's files: 40 more as its end comes near; opened again under the same filter (back from a
 *  message) it stands where it was */
function FilesPage({ place, sig, children }: { place: RefObject<{ sig: string; y: number; more: number }>; sig: string; children: (ctl: Ref<FilesHandle>, start: number) => ReactNode }) {
  const { phone } = useDims()
  const ctl = useRef<FilesHandle>(null), sc = useRef<ScrollViewInstance>(null)
  const [from] = useState(() => (place.current.sig === sig ? { ...place.current } : { y: 0, more: 0 }))
  useLayoutEffect(() => {
    const el = node(sc.current)
    if (el && from.y) el.scrollTop = from.y
  }, [])
  const pad = phone ? 14 : 24
  return (
    <ScrollView ref={sc} {...({ dataSet: { scroller: "1", chatfiles: "1" } } as object)} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} showsVerticalScrollIndicator={false} scrollEventThrottle={64}
      contentOffset={web ? undefined : { x: 0, y: from.y }} contentContainerStyle={{ paddingHorizontal: pad, paddingTop: phone ? 12 : 16, paddingBottom: 30 }}
      onScroll={(e) => {
        const { contentOffset: o, contentSize: c, layoutMeasurement: m } = e.nativeEvent
        place.current = { sig, y: o.y, more: ctl.current?.shown() ?? 0 }
        if (o.y + m.height >= c.height - 400) ctl.current?.more()
      }}>
      {children(ctl, from.more)}
    </ScrollView>
  )
}

/** the exact time of a message, which nothing beside it says any more: a tooltip and the name of its bubble on the web;
 *  the apps' screen readers find it before the words */
function Timed({ at, children }: { at: string; children: ReactNode }) {
  if (web) return <View {...tip(at)} role="group" aria-label={at}>{children}</View>
  return <View><Text accessibilityLabel={at} style={{ position: "absolute", width: 1, height: 1, color: "transparent" }}> </Text>{children}</View>
}

/** one message. Drawn again only when it, or what can be done with the notes, changes */
const Message = memo(function Message({ x, chat, h, max, own, today, lang, onDone, onLater, onFind, keep }: {
  x: ChatItem; chat: Chat; h: RowHandlers; max: number; own: string | null; today: number; lang: "en" | "zh"
  onDone: (n: Note) => void; onLater: (n: Note) => void; onFind: (n: Note) => void; keep: Map<string, number>
}) {
  const th = useTheme()
  const { t } = useT()
  const place = web ? null : { onLayout: (e: any) => { keep.set(x.key, e.nativeEvent.layout.y) } }
  const photo = th.bgMode === "photo", quiet = photo ? th.softTone.sub : th.sub
  const box = photo ? { backgroundColor: th.soft, borderRadius: 8, paddingHorizontal: 6, overflow: "hidden" as const } : null
  if (x.k === "time") return (
    <View {...place} {...({ dataSet: { msgtime: x.key, ...(x.first ? { msgday: dayKey(x.t) } : {}) } } as object)} style={{ alignItems: "center", marginTop: 24, marginBottom: 2 }}>
      <Text accessibilityRole={x.first ? "header" : undefined} style={[cjk(400, 12, { color: quiet, lineHeight: 16, fontVariant: ["tabular-nums"] }), box]}>{x.first ? dayTime(x.t, today, lang, x.clock) : hhmm(x.t)}</Text>
    </View>
  )
  const n = x.note
  if (x.k === "due") return <Animated.View {...place} exiting={OUT}><Due n={n} at={x.t} chat={chat} max={max} said={dayTime(x.t, today, lang)} onDone={onDone} onLater={onLater} onFind={onFind} off={!!h.selected} /></Animated.View>
  const day = plannedFor(n)
  return (
    <Animated.View {...place} {...({ dataSet: { msg: x.key } } as object)} exiting={OUT}>
      <SlideIn on={n.id === h.lastAdded} style={{ marginTop: 14, alignItems: "flex-end" }}>
        <Selectable note={n} h={h}>
          <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
            <SwipeRow note={n} h={h} place={{ key: n.id }} bubble={19}>
              <Words acts="left">
                <Timed at={dayTime(x.t, today, lang, !(anyTime(n) && n.at === x.t))}>
                  <Bubble radius={19} corner={MINE} style={{ maxWidth: max, paddingVertical: 10, paddingHorizontal: 14 }}>
                    <MineSaid note={n} h={h} own={own} day={day == null ? null : t.chats.forDay(dates.dayBar(lang, day, dayKey(day) === dayKey(today)))} />
                  </Bubble>
                </Timed>
              </Words>
            </SwipeRow>
          </View>
        </Selectable>
      </SlideIn>
    </Animated.View>
  )
})
function MineSaid({ note, h, own, day }: { note: Note; h: RowHandlers; own: string | null; day: string | null }) {
  const th = useTheme()
  return <Said note={note} tone={th as Tone} h={h} size={15.5} hideTag={own} day={day} />
}

/** a reminder that is due: a message from the chat, with its picture, where it rang. Done and Tomorrow do what the
 *  notification's buttons do; a tap on the words goes to the note */
function Due({ n, at, chat, max, said, onDone, onLater, onFind, off }: { n: Note; at: number; chat: Chat; max: number; /** its time, with the day */ said: string; onDone: (n: Note) => void; onLater: (n: Note) => void; onFind: (n: Note) => void; off: boolean }) {
  const { t, lang, font } = useT()
  const th = useTheme()
  const day = dayKey(shownAt(n)) !== dayKey(at) ? dates.dayBar(lang, shownAt(n), false) : null // rang ahead of its day
  return (
    <View {...({ dataSet: { msg: `due:${n.id}`, due: n.id } } as object)} style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 14 }}>
      <ChatPicture chat={chat} size={30} />
      <View style={{ flexShrink: 1 }}><Timed at={said}><Theirs style={{ maxWidth: max, paddingVertical: 10, paddingHorizontal: 14 }}>
        <DueBody>
          {(ink, sub, soft) => (
            <>
              <Pressable disabled={off} onPress={() => onFind(n)} accessibilityRole="button" style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }, NO_RING]}>
                <Text style={font(400, 12.5, { color: sub, lineHeight: 17 })}>{[t.chats.reminder, day].filter(Boolean).join(" · ")}</Text>
                <Text numberOfLines={4} style={cjk(400, 15.5, { color: ink, lineHeight: 22 })}>{firstLine(n.body) || n.files?.[0]?.name || t.untitled}</Text>
              </Pressable>
              {!off && (
                <View style={{ flexDirection: "row", gap: 8, marginTop: 9 }}>
                  {([["done", t.alert.done, onDone], ...(onItsDay({ note: n, at }) ? [["later", t.alert.later, onLater]] : [])] as [string, string, (n: Note) => void][]).map(([k, label, f]) => (
                    <Pressable key={k} onPress={() => f(n)} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 6, bottom: 6 }} {...({ dataSet: { duebtn: k } } as object)}
                      style={({ pressed }) => [{ borderRadius: 12, paddingVertical: 5, paddingHorizontal: 12, backgroundColor: soft, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                      <Text style={font(500, 13.5, { color: ink, lineHeight: 20 })}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          )}
        </DueBody>
      </Theirs></Timed></View>
    </View>
  )
}
/** the left bubble: the theme's sheet (white, a lifted dark), glass in the glass themes */
function Theirs({ style, children }: { style: object; children: ReactNode }) {
  const th = useTheme()
  if (th.classic) return <Panel radius={19} corner={THEIRS} style={style}>{children}</Panel>
  if (th.surface === "glass") return <Glass dark={th.dark} radius={19} corner={THEIRS} style={style}>{children}</Glass>
  // on a white page a white bubble needs a hair around it
  const same = th.sheet.toUpperCase() === th.page.toUpperCase()
  return <View style={[{ borderRadius: 19, ...THEIRS, backgroundColor: th.sheet, boxShadow: same || !th.dark ? `0px 0px 0px 1px ${alpha(th.ink, same ? 0.09 : 0.03)}` : undefined }, style]}>{children}</View>
}
/** the words on it, in the colours of what they stand on */
function DueBody({ children }: { children: (ink: string, sub: string, soft: string) => ReactNode }) {
  const th = useTheme()
  return <>{children(th.ink, th.sub, softOf(th))}</>
}
