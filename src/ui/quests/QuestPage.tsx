/** The quest book's page (EV0-149). /quests/<book> = its map, `?quest=` = one quest open beside it (a sheet on phones);
 *  /quests = the only book, a list of several, or a word on how to get one. */
import { Redirect, router, useLocalSearchParams, usePathname } from "expo-router"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { BackHandler, Platform, Pressable, ScrollView, Text, View } from "react-native"
import { useReducedMotion } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { CHATS } from "../../lib/chats"
import { calendarPath, useChatsLook } from "../../lib/chatsPref"
import { dates } from "../../lib/i18n"
import { useT } from "../../lib/lang"
import { cardAt, makeBook, minZoom, openCam, opensNext, questCam, QUESTS, readyOnes, rowId, stepSound, UNIT, wholeBox, camFor, type Book, type BookRow, type Cam, type Quest, type Tick } from "../../lib/quests"
import { play, soundsReady, useSounds } from "../../lib/questSound"
import { useStore } from "../../lib/store"
import { openPage, sayParams, stay, stepBack, useBackCloses, useTakesBack, whenStill } from "../../lib/webHistory"
import { Rail, RAIL_W } from "../chats/Rail"
import { useDims } from "../compact"
import { Icon, type IconName } from "../Icon"
import { Menu, PickMenu, type PickItem } from "../Menu"
import { tip } from "../NoteTray"
import { Screen } from "../Screen"
import { Divider, Row, Sheet, SheetTitle, useSheetTone } from "../Sheet"
import { OnTone, useTheme } from "../ThemeProvider"
import { cjk, NO_RING } from "../theme"
import { useToast } from "../Toast"
import { Medal } from "./Art"
import { useQuestLook, type QuestLook } from "./look"
import { QuestList } from "./QuestList"
import { MiniMap, QuestMap, type MapHandle, type Moment } from "./QuestMap"
import { NeedRow, QuestPanel, stateWord } from "./QuestPanel"
import { Slide } from "./Slide"

const web = Platform.OS === "web"
const PANEL = 372
/** the least room for the map with the panel beside it */
const BESIDE = 660

/** the page's frame: the Chats look has its side bar on wide screens */
function Frame({ children }: { children: ReactNode }) {
  const look = useQuestLook(), chats = useChatsLook(), { phone } = useDims()
  return (
    <Screen still full balls="plain">
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: look.bg }}>
        {chats && !phone && <View style={{ width: RAIL_W + 1, flexDirection: "row", backgroundColor: look.rail, borderRightWidth: 1, borderRightColor: look.hair }}><Rail /></View>}
        <View style={{ flex: 1, minWidth: 0 }}><OnTone tone={look.tone}>{children}</OnTone></View>
      </View>
    </Screen>
  )
}
/** the line at the top, as a chat's: picture, name, a few words, buttons; the gold line under it = how much is done */
function Head({ picture, name, sub, part, children, back }: { picture: string; name: string; sub: string; part?: number; children?: ReactNode; /** up one (the list of books) */ back?: () => void }) {
  const look = useQuestLook(), { phone } = useDims(), chats = useChatsLook(), { t } = useT(), top = useSafeAreaInsets().top
  const leave = back ?? (phone || !chats ? () => openPage(chats ? CHATS : calendarPath()) : undefined)
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: top, height: top + (phone ? 65 : 69), paddingLeft: leave ? (phone ? 8 : 14) : 24, paddingRight: phone ? 5 : 15, borderBottomWidth: 1, borderBottomColor: look.hair, backgroundColor: look.bg, zIndex: 3 }}>
      {leave && <Pressable onPress={leave} accessibilityRole="button" accessibilityLabel={t.back} hitSlop={8} {...({ dataSet: { questbtn: "back" } } as object)} style={({ pressed }) => [{ width: 32, height: 40, marginRight: -4, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}><Icon name="left" size={23} sw={1.7} color={look.ink} /></Pressable>}
      <Medal icon={picture} size={42} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} accessibilityRole="header" style={cjk(600, 16.5, { color: look.ink, lineHeight: 22 })}>{name}</Text>
        <Text numberOfLines={1} {...({ dataSet: { questsub: "1" } } as object)} style={cjk(400, 12.5, { color: look.sub, marginTop: 1, lineHeight: 17 })}>{sub}</Text>
      </View>
      <View style={{ flexDirection: "row" }}>{children}</View>
      {part != null && <View {...({ dataSet: { questline: part.toFixed(3) } } as object)} style={{ position: "absolute", left: 0, bottom: -1, height: 3, width: `${part * 100}%`, backgroundColor: look.gold }} />}
    </View>
  )
}
function HeadButton({ icon, label, hook, onPress }: { icon: IconName; label: string; hook: string; onPress: () => void }) {
  return <Pressable {...tip(label)} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} {...({ dataSet: { questbtn: hook } } as object)} style={({ pressed }) => [{ width: 39, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}><Icon name={icon} size={20} sw={1.7} color={useQuestLook().ink} /></Pressable>
}

function useBooks() {
  const { books } = useStore()
  return useMemo(() => { const all = [...books].sort((a, b) => a.made - b.made || (a.id < b.id ? -1 : 1)); return { all, open: all.filter((b) => !b.aside), aside: all.filter((b) => b.aside) } }, [books])
}
const tickMap = (ticks: Tick[]) => new Map(ticks.map((x) => [x.id, x]))

// ---- /quests ----
export function QuestBooks() {
  const { open, aside } = useBooks(), { all } = useLocalSearchParams<{ all?: string }>()
  if (open.length === 1 && !aside.length || (open.length === 1 && !all)) return <Redirect href={stay(`${QUESTS}/${open[0].id}`) as never} />
  return <Frame>{open.length || aside.length ? <BookList open={open} aside={aside} /> : <NoBook />}</Frame>
}
function NoBook() {
  const look = useQuestLook(), { t } = useT()
  const [agents, setAgents] = useState(false)
  return <>
    <Head picture="flag" name={t.quests.title} sub={t.quests.emptyTitle} />
    <View {...({ dataSet: { questempty: "1" } } as object)} style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 30, paddingBottom: 90 }}>
      <Medal icon="peak" size={84} />
      <Text style={cjk(600, 20, { color: look.ink, marginTop: 20, textAlign: "center" })}>{t.quests.emptyTitle}</Text>
      <Text style={cjk(400, 15, { color: look.sub, marginTop: 8, lineHeight: 23, textAlign: "center", maxWidth: 340 })}>{t.quests.empty}</Text>
      <Pressable onPress={() => setAgents(true)} accessibilityRole="button" {...({ dataSet: { questbtn: "connect" } } as object)} style={({ pressed }) => ({ marginTop: 22, height: 46, paddingHorizontal: 22, borderRadius: 12, borderWidth: 1.5, borderColor: look.area.blue, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
        <Text style={cjk(600, 15, { color: look.ink })}>{t.quests.connect}</Text>
      </Pressable>
    </View>
    <Menu open={agents} onClose={() => setAgents(false)} only="settings" at="agents" />
  </>
}
function BookList({ open, aside }: { open: BookRow[]; aside: BookRow[] }) {
  const s = useStore(), look = useQuestLook(), { t } = useT()
  const [undo, setUndo] = useState<BookRow | null>(null)
  const line = (b: BookRow) => {
    const x = makeBook(b, s.quests, tickMap(s.ticks)), n = x.quests.length
    return (
      <Pressable key={b.id} disabled={!!b.aside && !b.change} onPress={() => (b.aside ? setUndo(b) : openPage(`${QUESTS}/${b.id}`))} accessibilityRole="button" {...({ dataSet: { book: b.id } } as object)}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 72, opacity: pressed ? 0.6 : 1 }, NO_RING]}>
        <View style={{ opacity: b.aside ? 0.45 : 1 }}><Medal icon={b.icon} size={46} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={cjk(600, 16, { color: b.aside ? look.sub : look.ink, lineHeight: 22 })}>{b.name}</Text>
          <Text style={cjk(400, 12.5, { color: look.sub, lineHeight: 18 })}>{b.aside ? t.quests.away : t.quests.done(x.done, n)}</Text>
          {!b.aside && <View style={{ height: 3, backgroundColor: look.soft, marginTop: 7 }}><View style={{ height: 3, width: `${n ? (x.done / n) * 100 : 0}%`, backgroundColor: look.gold }} /></View>}
        </View>
        {b.aside && b.change ? <Text style={cjk(500, 14, { color: look.ink })}>{t.quests.undoDo}</Text> : b.aside ? null : <Icon name="chev" size={15} sw={1.8} color={look.sub} />}
      </Pressable>
    )
  }
  return <>
    <Head picture="flag" name={t.quests.title} sub={t.quests.books} />
    <ScrollView {...({ dataSet: { scroller: "1" } } as object)} contentContainerStyle={{ padding: 20, width: "100%", maxWidth: 620, alignSelf: "center" }}>{open.map(line)}{aside.map(line)}</ScrollView>
    <UndoSheet row={undo} onClose={() => setUndo(null)} />
  </>
}

/** what an agent changed last, and the button that takes it back */
function UndoSheet({ row, onClose }: { row: BookRow | null; onClose: () => void }) {
  const tone = useSheetTone()
  return <Sheet open={!!row} onClose={onClose}>{row && <OnTone tone={tone}><UndoLines row={row} onClose={onClose} /></OnTone>}</Sheet>
}
function UndoLines({ row, onClose }: { row: BookRow; onClose: () => void }) {
  const s = useStore(), { t, lang } = useT(), th = useTheme(), toast = useToast()
  /** the change as it was when the sheet opened: another one is not undone unseen */
  const c = useRef(row.change).current
  const [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null)
  if (!c) return null
  const go = async () => {
    setBusy(true); setSaid(null)
    const r = await s.undoAgent({ ...row, change: c })
    setBusy(false)
    if (r === "ok") { onClose(); toast(t.quests.undone) } else setSaid(r === "late" ? t.quests.undoLate : t.quests.undoFailed)
  }
  return (
    <View {...({ dataSet: { questundo: c.id } } as object)}>
      <SheetTitle>{t.quests.undo}</SheetTitle>
      <Text style={cjk(500, 15, { color: th.ink, lineHeight: 22 })}>{t.quests.did[c.did](c.n)}</Text>
      <Text style={cjk(400, 14, { color: th.sub, lineHeight: 21, marginTop: 2 })}>{t.quests.by(c.by, dates.dayTime(lang, c.at))}</Text>
      <Text style={cjk(400, 14, { color: said ? th.danger : th.sub, lineHeight: 21, marginTop: 8 })}>{said ?? t.quests.undoKeeps}</Text>
      <Divider gap={14} />
      <View {...({ dataSet: { questbtn: "undo" } } as object)}><Row label={t.quests.undoDo} onPress={busy ? undefined : go} /></View>
      <Row label={t.cancel} onPress={onClose} />
    </View>
  )
}

// ---- /quests/<book> ----
export function QuestBook({ id }: { id: string }) {
  const s = useStore(), { all } = useBooks(), { t } = useT(), look = useQuestLook()
  const row = all.find((b) => b.id === id)
  const book = useMemo(() => (row && !row.aside ? makeBook(row, s.quests, tickMap(s.ticks)) : null), [row, s.quests, s.ticks])
  if (!row || !book) return (
    <Frame>
      <Head picture="flag" name={t.quests.title} sub={row ? t.quests.away : ""} back={() => openPage(QUESTS)} />
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 30 }}><Text style={cjk(400, 15, { color: look.sub, textAlign: "center" })}>{row ? t.quests.away : t.quests.gone}</Text></View>
    </Frame>
  )
  return <Frame><Opened key={id} row={row} book={book} several={all.length > 1} /></Frame>
}
/** where each map was left, while the app runs */
const left = new Map<string, Cam>()

function Opened({ row, book, several }: { row: BookRow; book: Book; several: boolean }) {
  const s = useStore(), look = useQuestLook(), { t, lang } = useT(), still = useReducedMotion(), inset = useSafeAreaInsets()
  const path = usePathname(), want = useLocalSearchParams<{ quest?: string }>().quest
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null), [cam, setCam] = useState<Cam | null>(null)
  const map = useRef<MapHandle>(null), beside = (room?.w ?? 0) >= BESIDE, narrow = useDims().phone
  const open = (want && (book.by.get(want) ?? book.aside.find((q) => q.id === want))) || null
  const [list, setList] = useState<null | "list" | "search">(null), [more, setMore] = useState(false), [undo, setUndo] = useState(false), [agents, setAgents] = useState(false)
  const [over, setOver] = useState<string | null>(null)
  const [moment, setMoment] = useState<Moment | null>(null)
  const sheetH = useRef(0), bookNow = useRef(book)
  bookNow.current = book

  // ---- which quest is open: in the address; `trail` = the steps of the browser's history that opened them ----
  const trail = useRef<string[]>([])
  const pick = useCallback((q: string) => {
    setOver(null); setList(null)
    if (q === want) return
    play("open")
    trail.current.push(q)
    sayParams({ quest: q }, true)
  }, [want])
  const close = useCallback(() => {
    if (!want) return
    const n = trail.current.length
    trail.current = []
    if (web && n) stepBack(n)
    sayParams({ quest: undefined }, false)
  }, [want])
  useTakesBack((p, query) => {
    const q = query.get("quest") ?? undefined
    if (p !== path || q === want) return false
    const tr = trail.current
    if (!q) tr.length = 0
    else if (tr[tr.length - 2] === q || tr.length === 1) tr.pop()
    else tr.push(q)
    router.setParams({ quest: q } as never)
    return true
  })
  useEffect(() => {
    if (web || !open) return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { close(); return true })
    return () => sub.remove()
  }, [!!open, close]) // eslint-disable-line react-hooks/exhaustive-deps
  useBackCloses(!!list && !beside, () => setList(null))
  useEffect(() => {
    if (!web) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || more || undo || agents || document.querySelector("[aria-modal=true],[role=dialog]")) return
      if (list) setList(null); else close()
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [list, more, undo, agents, close])

  // ---- the camera ----
  const camOf = useCallback((q: Quest, r: { w: number; h: number }, now: number | null) => {
    const side = r.w >= BESIDE
    return questCam(bookNow.current, q, { ...r, ...(side ? { right: PANEL } : { bottom: sheetH.current || r.h * 0.55 }) }, now, side ? 1.25 : 0.95)
  }, [])
  const start = useCallback((r: { w: number; h: number }) => {
    const q = want ? bookNow.current.by.get(want) : undefined
    return q ? camOf(q, r, null) : left.get(book.id) ?? openCam(bookNow.current, r)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const gone = useRef<string | null>(null)
  const goTo = (q: Quest | null) => { if (!q || gone.current === q.id || !room || !map.current || !book.by.has(q.id)) return; gone.current = q.id; map.current.go(camOf(q, room, map.current.cam().z), still ? 1 : 620) }
  useEffect(() => { if (!open) gone.current = null; else if (beside || sheetH.current) goTo(open) }, [open?.id, !!room]) // eslint-disable-line react-hooks/exhaustive-deps
  const rest = useCallback((c: Cam, r: { w: number; h: number }) => { left.set(book.id, c); setCam(c); setRoom(r) }, [book.id])
  const seeAll = () => room && map.current?.go(camFor(wholeBox(book), { ...room, ...(open && beside ? { right: PANEL } : {}) }, 1, 24), still ? 1 : 620)
  const turn = useRef(0)
  const goReady = () => {
    const r = readyOnes(book)
    if (!r.length || !room) return
    const q = r[turn.current++ % r.length]
    map.current?.go(questCam(book, q, { ...room, ...(open && beside ? { right: PANEL } : {}) }, null, beside ? 1 : 0.95), still ? 1 : 620)
  }

  // ---- done, and what is heard (the web) ----
  const sounds = useSounds()
  useEffect(() => soundsReady(), [sounds])
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const complete = (q: Quest) => {
    const next = opensNext(book, q.id).map((x) => x.id)
    timers.current.forEach(clearTimeout)
    s.tickQuest(rowId(book.id, q.id), null, true)
    play("done")
    timers.current = next.length ? [setTimeout(() => play("next"), 1150)] : []
    if (still || !book.by.has(q.id)) return setMoment(null)
    setMoment({ id: q.id, next, lit: false })
    timers.current.push(setTimeout(() => setMoment({ id: q.id, next, lit: true }), 1200), setTimeout(() => setMoment(null), 2100))
  }
  const notDone = (q: Quest) => {
    timers.current.forEach(clearTimeout)
    setMoment(null)
    s.tickQuest(rowId(book.id, q.id), null, false)
  }
  const step = (q: Quest, k: string, on: boolean) => {
    if (on) play(stepSound(q.ticked.size + 1))
    s.tickQuest(rowId(book.id, q.id), k, on)
  }
  const hold = useMemo(() => (moment && !moment.lit ? new Set(moment.next) : undefined), [moment])

  const hovered = over ? book.by.get(over) ?? null : null
  const hot = hovered ?? (open && open.state === 0 && open.needs.length && book.by.has(open.id) && !moment ? open : null)
  const items: PickItem[] = [
    ...(narrow ? [{ key: "list", label: t.quests.list, icon: "list", on: false } as PickItem] : []),
    ...(several ? [{ key: "books", label: t.quests.books, icon: "quest", on: false } as PickItem] : []),
    ...(row.change ? [{ key: "undo", label: t.quests.undo, icon: "undo", on: false } as PickItem] : []),
    { key: "agents", label: t.quests.connect, icon: "plug", on: false },
  ]
  const panel = open && <QuestPanel book={book} q={open} still={still} sheet={beside ? undefined : { max: Math.round((room?.h ?? 700) * 0.66) }} bottom={beside ? 26 : inset.bottom + 22}
    onStep={(k, on) => step(open, k, on)} onComplete={() => complete(open)} onBack={() => notDone(open)} onNeed={pick} onClose={close} />
  const side = { position: "absolute", right: 0, top: 0, bottom: 0, width: PANEL, backgroundColor: look.bg, borderLeftWidth: 1, borderLeftColor: look.hair } as const
  const shift = beside && (open || list) ? PANEL : 0
  return <>
    <Head picture={book.icon} name={book.name} sub={t.quests.done(book.done, book.quests.length)} part={book.quests.length ? book.done / book.quests.length : 0} back={several && narrow ? () => openPage(`${QUESTS}?all=1`) : undefined}>
      <HeadButton icon="search" label={t.quests.search} hook="search" onPress={() => setList("search")} />
      {!narrow && <HeadButton icon="list" label={t.quests.list} hook="list" onPress={() => setList(list === "list" ? null : "list")} />}
      <HeadButton icon="more" label={t.more} hook="more" onPress={() => setMore(true)} />
    </Head>
    <View style={{ flex: 1, overflow: "hidden" }}>
      <QuestMap ref={map} book={book} look={look} start={start} alive={path.startsWith(QUESTS)} still={still} held={setOver} hot={hot} hold={hold} moment={moment} onPick={pick} onEmpty={close} onRest={rest}>
        {(c, r, at) => <>
          {!narrow && r.w - shift >= 480 && <View style={{ position: "absolute", left: 20, bottom: 20 + inset.bottom }}><MiniMap book={book} look={look} c={c} room={r} go={(x, y) => map.current?.go({ x, y, z: map.current.cam().z }, still ? 1 : 420)} /></View>}
          <Tools look={look} z={cam?.z ?? at.z} style={{ right: (narrow ? 14 : 20) + shift, bottom: (narrow ? 22 : 20) + inset.bottom }} least={minZoom(book, r)} ready={book.quests.some((q) => q.state === 1)}
            onZoom={(k) => map.current?.zoom(k)} onAll={seeAll} onReady={goReady} />
          {hovered && hovered.id !== open?.id && <Card key={hovered.id} book={book} q={hovered} at={at} room={{ w: r.w - shift, h: r.h }} full={r} look={look} />}
        </>}
      </QuestMap>
      {beside ? <>
        <Slide open={!!open} still={still} from="right" style={side}>{panel}</Slide>
        <Slide open={!!list} still={still} from="right" style={side}>{list && <QuestList book={book} typing={list === "search"} onPick={pick} onClose={() => setList(null)} />}</Slide>
      </> : <>
        <Slide open={!!open} still={still} from="bottom" onHeight={(h) => { sheetH.current = h; if (open) goTo(open) }} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: look.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, boxShadow: `0px 0px 0px 1px ${look.hair}, ${look.shadow}`, overflow: "hidden" }}>{panel}</Slide>
        {list && <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: look.bg }}><QuestList book={book} typing={list === "search"} onPick={(q) => { setList(null); whenStill(() => pick(q)) }} onClose={() => setList(null)} /></View>}
      </>}
    </View>
    <PickMenu open={more} onClose={() => setMore(false)} items={items} width={lang === "zh" ? 210 : 248} onPick={(k) => { if (k === "list") setList("list"); else if (k === "books") openPage(`${QUESTS}?all=1`); else if (k === "undo") setTimeout(() => setUndo(true), web ? 0 : 300); else setTimeout(() => setAgents(true), web ? 0 : 300) }} />
    <UndoSheet row={undo ? row : null} onClose={() => setUndo(false)} />
    <Menu open={agents} onClose={() => setAgents(false)} only="settings" at="agents" />
  </>
}

function Tools({ look, z, style, least, ready, onZoom, onAll, onReady }: { look: QuestLook; z: number; style: object; least: number; ready: boolean; onZoom: (k: number) => void; onAll: () => void; onReady: () => void }) {
  const { t } = useT()
  const b = (icon: IconName, label: string, hook: string, press: () => void, off?: boolean) => (
    <Pressable {...tip(label)} disabled={off} onPress={press} accessibilityRole="button" accessibilityLabel={label} {...({ dataSet: { questbtn: hook } } as object)} style={({ pressed }) => [{ width: 38, height: 38, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : pressed ? 0.5 : 1 }, NO_RING]}><Icon name={icon} size={18} sw={1.7} color={look.ink} /></Pressable>
  )
  return (
    <View style={[{ position: "absolute", flexDirection: "row", alignItems: "center", paddingVertical: 3, paddingHorizontal: 5, borderRadius: 20, backgroundColor: look.card, boxShadow: `0px 0px 0px 1px ${look.hair}, ${look.shadow}` }, style]}>
      {b("minus", t.quests.zoomOut, "out", () => onZoom(1 / 1.35), z <= least * 1.01)}
      <Text {...({ dataSet: { zoom: "1" } } as object)} style={cjk(500, 12.5, { width: 42, textAlign: "center", color: look.sub, fontVariant: ["tabular-nums"] })}>{Math.round(z * 100)}%</Text>
      {b("plus", t.quests.zoomIn, "in", () => onZoom(1.35), z >= 2.39)}
      {b("fit", t.quests.all, "fit", onAll)}
      {b("aim", t.quests.goReady, "ready", onReady, !ready)}
    </View>
  )
}

/** what a pointed-at quest needs, beside it */
const CARD_W = 282, MOST = 6
function Card({ book, q, at, room, full, look }: { book: Book; q: Quest; at: Cam; room: { w: number; h: number }; full: { w: number; h: number }; look: QuestLook }) {
  const { t } = useT(), needs = q.needs.map((k) => book.by.get(k)!), shown = needs.slice(0, needs.length > MOST ? MOST - 1 : MOST), rest = needs.length - shown.length
  const h = 46 + (needs.length ? 34 + shown.length * 42 + (rest ? 26 : 0) + 4 : 4)
  const w = Math.min(CARD_W, room.w - 20), on = (a: Quest) => ({ x: (a.x * UNIT - at.x) * at.z + full.w / 2, y: (a.y * UNIT - at.y) * at.z + full.h / 2 })
  const p = cardAt(on(q), q.reach * at.z * 1.1, { w, h }, room, needs.map(on))
  return (
    <View pointerEvents="none" {...({ dataSet: { questcard: q.id } } as object)} style={{ position: "absolute", left: p.x, top: p.y, width: w, height: h, borderRadius: 20, paddingHorizontal: 16, paddingTop: 12, backgroundColor: look.card, boxShadow: `0px 0px 0px 1px ${look.hair}, ${look.shadow}` }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10 }}>
        <Text numberOfLines={1} style={cjk(600, 16, { color: look.ink, flex: 1, lineHeight: 22 })}>{q.name}</Text>
        <Text style={cjk(400, 12.5, { color: q.state === 1 ? look.area[q.color] : look.sub })}>{stateWord(t, q)}</Text>
      </View>
      {needs.length > 0 && <Text style={cjk(400, 12.5, { color: look.sub, marginTop: 12, marginBottom: 2, lineHeight: 18 })}>{t.quests.needs(needs.length, needs.filter((a) => a.state === 2).length)}</Text>}
      {shown.map((a) => <NeedRow key={a.id} q={a} />)}
      {rest > 0 && <Text style={cjk(400, 12.5, { color: look.sub, lineHeight: 20, marginTop: 2 })}>{t.quests.moreNeeds(rest)}</Text>}
    </View>
  )
}
