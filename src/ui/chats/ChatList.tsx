/** the list of chats (EV0-142), and "Tucked away" (EV0-144), its last row, which opens as a list of its own: a picture, the name, the last note in a line, when, and how many to-dos are open. On a
 *  phone it is the page; on a wide screen it stands beside the chat, on a tablet held upright as pictures only */
import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Keyboard, Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { lastLine, ME, rowTime, TUCKED, TUCKED_PATH, type Chat, type ChatRow, type FileWords } from "../../lib/chats"
import { useT } from "../../lib/lang"
import { keepPlace, keptPlace } from "../../lib/scrollKeep"
import { openOver, useBackCloses } from "../../lib/webHistory"
import { useDims } from "../compact"
import { Icon, type IconName } from "../Icon"
import { tip } from "../NoteTray"
import { alpha, type Theme } from "../../lib/themes"
import { searchNotes, SearchPanel } from "../SearchPanel"
import { useTheme } from "../ThemeProvider"
import { cjk, inter, NO_RING } from "../theme"
import { HeldMenu, useHeld, type Held } from "./actions"
import { ChatPicture, TuckedPicture } from "./ChatPicture"
import { useChats } from "./ChatsData"
import { countOf, selOf, softOf } from "./tones"

export function useFileWords(): FileWords {
  const { t } = useT()
  return useMemo(() => ({ photo: t.chats.photo, file: t.chats.file, empty: t.chats.empty }), [t])
}

export function RoundButton({ icon, label, onPress, hook }: { icon: IconName; label: string; onPress: () => void; hook: string }) {
  const th = useTheme()
  return (
    <Pressable {...tip(label)} {...({ dataSet: { btn: hook } } as object)} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => [{ width: 36, height: 36, borderRadius: 18, backgroundColor: softOf(th), alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Icon name={icon} size={18} color={th.ink} />
    </Pressable>
  )
}

type Hands = { go: (id: string) => void; hold: (h: Held) => void }
/** how a row looks; `on` = the chat in use, or the one whose menu is open */
const lineBox = (th: Theme, on: boolean) => ({ pressed, hovered }: any) => [{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, backgroundColor: on ? selOf(th) : pressed || hovered ? alpha(th.ink, 0.035) : undefined }, NO_RING] as any

const Line = memo(function Line({ chat, last, time, todos, on, held, go, hold }: { chat: Chat; last: string; time: string; todos: number; on: boolean; held: boolean } & Hands) {
  const th = useTheme()
  const { t } = useT()
  const press = useHeld(chat, hold)
  const open = !chat.me && todos > 0 ? t.chats.todos(todos) : "" // "Me" has everybody's: no number
  return (
    <Pressable {...press} onPress={() => go(chat.id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={[chat.name, last, time, open].filter(Boolean).join(", ")} {...({ dataSet: { chatrow: chat.id, on: on ? "1" : "0" } } as object)}
      style={lineBox(th, on || held)}>
      <ChatPicture chat={chat} size={50} />
      <LineWords name={chat.name} pinned={chat.pinned} last={last} open={open} end={<Text numberOfLines={1} style={inter(400, 12, { color: th.sub, fontVariant: ["tabular-nums"] })}>{time}</Text>} />
    </Pressable>
  )
})
function LineWords({ name, pinned, last, open, end }: { name: string; pinned?: boolean; last: string; /** "3 to do" */ open: string; /** at the right of the name */ end: ReactNode }) {
  const th = useTheme()
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text numberOfLines={1} style={cjk(600, 16, { color: th.ink, flexShrink: 1, lineHeight: 22 })}>{name}</Text>
        {pinned && <View style={{ marginLeft: 7 }}><Icon name="pin" size={13} sw={1.6} color={th.sub} /></View>}
        <View style={{ flex: 1, minWidth: 8 }} />
        {end}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
        <Text numberOfLines={1} style={cjk(400, 14, { color: th.sub, flex: 1, lineHeight: 20 })}>{last}</Text>
        {!!open && <Text style={inter(500, 11.5, { color: countOf(th), marginLeft: 8 })}>{open}</Text>}
      </View>
    </View>
  )
}

/** "Tucked away": always the last row, whatever is written in its chats */
function GroupRow({ strip, onPress }: { strip?: boolean; onPress: () => void }) {
  const { tucked, tuckedTodos: n } = useChats()
  const th = useTheme()
  const { t } = useT()
  const chats = tucked.map((r) => r.chat), names = t.chats.names(chats.map((c) => c.name)), open = n ? t.chats.todos(n) : ""
  const same = { onPress, accessibilityRole: "button", accessibilityLabel: [t.chats.tucked, names, open].filter(Boolean).join(", "), dataSet: { chatrow: TUCKED } } as object
  if (strip) return <Pressable {...tip(t.chats.tucked)} {...same} style={dotBox(false)}><TuckedPicture chats={chats} size={50} /><Count n={n} /></Pressable>
  return (
    <Pressable {...same} style={lineBox(th, false)}>
      <TuckedPicture chats={chats} size={50} />
      <LineWords name={t.chats.tucked} last={names} open={open} end={<Icon name="chev" size={14} sw={1.7} color={th.sub} />} />
    </Pressable>
  )
}

/** the rows (`group` = those of "Tucked away"), where the list was scrolled to while the app is open */
function Rows({ current, strip, pad, group, onGroup }: { current: string | null; strip?: boolean; pad: number; group?: boolean; onGroup?: () => void }) {
  const { main, tucked, now, go } = useChats()
  const KEEP = group ? "chats:tucked" : "chats"
  const [held, hold] = useState<Held | null>(null)
  const { lang } = useT()
  const w = useFileWords()
  const bottom = useSafeAreaInsets().bottom
  const sc = useRef<ScrollViewInstance>(null)
  const open = useRef(go)
  open.current = go
  const [tap] = useState(() => (id: string) => { Keyboard.dismiss(); open.current(id) })
  const into = () => { Keyboard.dismiss(); if (onGroup) onGroup(); else openOver(TUCKED_PATH) }
  const back = useRef(keptPlace(KEEP, "")?.y ?? 0)
  useLayoutEffect(() => { if (back.current) sc.current?.scrollTo({ y: back.current, animated: false }) }, [])
  return (
    <>
    <ScrollView ref={sc} {...({ dataSet: { scroller: "1", chatlist: strip ? "strip" : "list", group: group ? "1" : "0" } } as object)} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: bottom + 16 }} scrollEventThrottle={64} contentOffset={Platform.OS === "web" ? undefined : { x: 0, y: back.current }}
      onScroll={(e) => keepPlace(KEEP, { y: e.nativeEvent.contentOffset.y, sig: "" })}>
      {(group ? tucked : main).map((r) => (strip ? <Dot key={r.chat.id} row={r} on={r.chat.id === current} held={r.chat.id === held?.chat.id} go={tap} hold={hold} />
        : <Line key={r.chat.id} chat={r.chat} last={lastLine(r.last, w)} time={rowTime(r.at, now, lang)} todos={r.todos} on={r.chat.id === current} held={r.chat.id === held?.chat.id} go={tap} hold={hold} />))}
      {!group && tucked.length > 0 && <GroupRow strip={strip} onPress={into} />}
    </ScrollView>
    <HeldMenu held={held} strip={strip} onClose={() => hold(null)} />
    </>
  )
}

const dotBox = (fill: false | string) => ({ pressed }: { pressed: boolean }) => [{ padding: 8, margin: 1, borderRadius: 18, alignSelf: "center", backgroundColor: fill || undefined, opacity: pressed ? 0.6 : 1 } as const, NO_RING]
/** the open to-dos, on a picture */
function Count({ n }: { n: number }) {
  const th = useTheme()
  if (!n) return null
  return (
    <View style={{ position: "absolute", right: 5, bottom: 5, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: th.page, alignItems: "center", justifyContent: "center" }}>
      <Text style={inter(600, 11.5, { color: countOf(th), fontVariant: ["tabular-nums"] })}>{n > 99 ? "99+" : n}</Text>
    </View>
  )
}
const Dot = memo(function Dot({ row: { chat, todos }, on, held, go, hold }: { row: ChatRow; on: boolean; held: boolean } & Hands) {
  const th = useTheme()
  const press = useHeld(chat, hold, chat.name)
  const { t } = useT()
  const n = chat.me ? 0 : todos
  return (
    <Pressable {...press} onPress={() => go(chat.id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={n ? `${chat.name}, ${t.chats.todos(n)}` : chat.name} {...({ dataSet: { chatrow: chat.id, on: on ? "1" : "0" } } as object)}
      style={dotBox((on || held) && selOf(th))}>
      <ChatPicture chat={chat} size={50} />
      <Count n={n} />
    </Pressable>
  )
})

/** `group` = "Tucked away" stands in the list's place; `onGroup` opens it there (without it, as on phones: as a page) */
type Group = { group?: boolean; onGroup?: () => void; onBack?: () => void }
/** the list with its title, search and "+", or the group with its title and the way back. `onMenu` = phones: the side
 *  menu's button */
export function ChatList({ current, onNew, onMenu, group, onGroup, onBack }: { current: string | null; onNew?: () => void; onMenu?: () => void } & Group) {
  const { t, lang } = useT()
  const th = useTheme()
  const top = useSafeAreaInsets().top
  const { phone } = useDims()
  const [q, setQ] = useState<string | null>(null)
  useBackCloses(q != null && phone, () => setQ(null))
  if (q != null) return <ChatSearch q={q} setQ={setQ} onClose={() => setQ(null)} />
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: phone ? 12 : 8, paddingTop: top + 16, paddingBottom: phone ? 10 : 12, paddingHorizontal: phone ? 14 : 12 }}>
        {group && onBack && <RoundButton icon="back" label={t.back} onPress={onBack} hook="tuckedback" />}
        {onMenu && <RoundButton icon="burger" label={t.menu} onPress={onMenu} hook="burger" />}
        <Text accessibilityRole="header" numberOfLines={1} style={cjk(700, group && !phone ? 21 : 24, { color: th.ink, flex: 1, letterSpacing: lang === "zh" ? 0 : -0.4, lineHeight: 36 })}>{group ? t.chats.tucked : t.chats.title}</Text>
        {!group && <View style={{ flexDirection: "row", gap: 8 }}>
          <RoundButton icon="search" label={t.chats.searchAll} onPress={() => setQ("")} hook="chatsearch" />
          <RoundButton icon="plus" label={t.chats.newChat} onPress={() => onNew?.()} hook="newchat" />
        </View>}
      </View>
      <Rows key={group ? 1 : 0} current={current} pad={phone ? 2 : 0} group={group} onGroup={onGroup} />
    </>
  )
}

/** pictures only, with the number of open to-dos on them */
export function ChatStrip({ current, onNew, onSearch, group, onGroup, onBack }: { current: string | null; onNew: () => void; onSearch: () => void } & Group) {
  const { t } = useT()
  const top = useSafeAreaInsets().top
  return (
    <>
      <View style={{ paddingTop: top + 16, alignItems: "center", gap: 8, marginBottom: 12 }}>
        {group && onBack ? <RoundButton icon="back" label={t.back} onPress={onBack} hook="tuckedback" /> : <RoundButton icon="search" label={t.chats.searchAll} onPress={onSearch} hook="chatsearch" />}
      </View>
      <Rows key={group ? 1 : 0} current={current} strip pad={0} group={group} onGroup={onGroup} />
      {!group && <View style={{ paddingVertical: 20, alignItems: "center" }}><RoundButton icon="plus" label={t.chats.newChat} onPress={onNew} hook="newchat" /></View>}
    </>
  )
}

/** search over every chat's name and every note; a note opens in "Me", where all of them are */
export function ChatSearch({ q, setQ, onClose, plain = true }: { q: string; setQ: (q: string) => void; onClose: () => void; plain?: boolean }) {
  const { rows, sorted, go } = useChats()
  const { t } = useT()
  const th = useTheme()
  const { phone } = useDims()
  const k = q.trim().toLowerCase()
  const results = useMemo(() => searchNotes(sorted, k), [sorted, k])
  const found = k ? rows.filter((r) => r.chat.name.toLowerCase().includes(k.replace(/^#/, "")) || r.chat.filter.tags.some((x) => x.toLowerCase().includes(k.replace(/^#/, "")))) : []
  return (
    <SearchPanel q={q} setQ={setQ} results={results} placeholder={t.chats.searchAll} plain={plain} pad={phone ? 14 : 12} onClose={onClose} onPick={(n) => { onClose(); go(ME, n.id) }}
      above={found.length > 0 && (
        <View style={{ marginBottom: 18, marginTop: -14 }}>
          {found.map(({ chat }) => (
            <Pressable key={chat.id} onPress={() => { onClose(); go(chat.id) }} accessibilityRole="button" {...({ dataSet: { chathit: chat.id } } as object)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 7, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <ChatPicture chat={chat} size={36} />
              <Text numberOfLines={1} style={cjk(600, 15.5, { color: th.ink, flexShrink: 1 })}>{chat.name}</Text>
            </Pressable>
          ))}
        </View>
      )} />
  )
}
