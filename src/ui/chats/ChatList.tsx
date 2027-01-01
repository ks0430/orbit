/** the list of chats (EV0-142): a picture, the name, the last note in a line, when, and how many to-dos are open. On a
 *  phone it is the page; on a wide screen it stands beside the chat, on a tablet held upright as pictures only */
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Keyboard, Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { lastLine, ME, rowTime, type Chat, type ChatRow, type FileWords } from "../../lib/chats"
import { useT } from "../../lib/lang"
import { keepPlace, keptPlace } from "../../lib/scrollKeep"
import { useBackCloses } from "../../lib/webHistory"
import { useDims } from "../compact"
import { Icon, type IconName } from "../Icon"
import { tip } from "../NoteTray"
import { alpha } from "../../lib/themes"
import { searchNotes, SearchPanel } from "../SearchPanel"
import { useTheme } from "../ThemeProvider"
import { cjk, inter, NO_RING } from "../theme"
import { ChatPicture } from "./ChatPicture"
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

const Line = memo(function Line({ chat, last, time, todos, on, go }: { chat: Chat; last: string; time: string; todos: number; on: boolean; go: (id: string) => void }) {
  const th = useTheme()
  const { t } = useT()
  const open = !chat.me && todos > 0 ? t.chats.todos(todos) : "" // "Me" has everybody's: no number
  return (
    <Pressable onPress={() => go(chat.id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={[chat.name, last, time, open].filter(Boolean).join(", ")} {...({ dataSet: { chatrow: chat.id, on: on ? "1" : "0" } } as object)}
      style={({ pressed, hovered }: any) => [{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, backgroundColor: on ? selOf(th) : pressed || hovered ? alpha(th.ink, 0.035) : undefined }, NO_RING]}>
      <ChatPicture chat={chat} size={50} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text numberOfLines={1} style={cjk(600, 16, { color: th.ink, flexShrink: 1, lineHeight: 22 })}>{chat.name}</Text>
          {chat.pinned && <View style={{ marginLeft: 7 }}><Icon name="pin" size={13} sw={1.6} color={th.sub} /></View>}
          <View style={{ flex: 1, minWidth: 8 }} />
          <Text numberOfLines={1} style={inter(400, 12, { color: th.sub, fontVariant: ["tabular-nums"] })}>{time}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
          <Text numberOfLines={1} style={cjk(400, 14, { color: th.sub, flex: 1, lineHeight: 20 })}>{last}</Text>
          {!!open && <Text style={inter(500, 11.5, { color: countOf(th), marginLeft: 8 })}>{open}</Text>}
        </View>
      </View>
    </Pressable>
  )
})

const KEEP = "chats"
/** the rows, where the list was scrolled to while the app is open */
function Rows({ current, strip, pad }: { current: string | null; strip?: boolean; pad: number }) {
  const { rows, now, go } = useChats()
  const { lang } = useT()
  const w = useFileWords()
  const bottom = useSafeAreaInsets().bottom
  const sc = useRef<ScrollViewInstance>(null)
  const open = useRef(go)
  open.current = go
  const [tap] = useState(() => (id: string) => { Keyboard.dismiss(); open.current(id) })
  const back = useRef(keptPlace(KEEP, "")?.y ?? 0)
  useLayoutEffect(() => { if (back.current) sc.current?.scrollTo({ y: back.current, animated: false }) }, [])
  return (
    <ScrollView ref={sc} {...({ dataSet: { scroller: "1", chatlist: strip ? "strip" : "list" } } as object)} style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: bottom + 16 }} scrollEventThrottle={64} contentOffset={Platform.OS === "web" ? undefined : { x: 0, y: back.current }}
      onScroll={(e) => keepPlace(KEEP, { y: e.nativeEvent.contentOffset.y, sig: "" })}>
      {rows.map((r) => (strip ? <Dot key={r.chat.id} row={r} on={r.chat.id === current} go={tap} />
        : <Line key={r.chat.id} chat={r.chat} last={lastLine(r.last, w)} time={rowTime(r.at, now, lang)} todos={r.todos} on={r.chat.id === current} go={tap} />))}
    </ScrollView>
  )
}

const Dot = memo(function Dot({ row: { chat, todos }, on, go }: { row: ChatRow; on: boolean; go: (id: string) => void }) {
  const th = useTheme()
  const { t } = useT()
  const n = chat.me ? 0 : todos
  return (
    <Pressable {...tip(chat.name)} onPress={() => go(chat.id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={n ? `${chat.name}, ${t.chats.todos(n)}` : chat.name} {...({ dataSet: { chatrow: chat.id, on: on ? "1" : "0" } } as object)}
      style={({ pressed }) => [{ padding: 8, margin: 1, borderRadius: 18, alignSelf: "center", backgroundColor: on ? selOf(th) : undefined, opacity: pressed ? 0.6 : 1 }, NO_RING]}>
      <ChatPicture chat={chat} size={50} />
      {n > 0 && (
        <View style={{ position: "absolute", right: 5, bottom: 5, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: th.page, alignItems: "center", justifyContent: "center" }}>
          <Text style={inter(600, 11.5, { color: countOf(th), fontVariant: ["tabular-nums"] })}>{n > 99 ? "99+" : n}</Text>
        </View>
      )}
    </Pressable>
  )
})

/** the list with its title, search and "+". `onMenu` = phones: the side menu's button */
export function ChatList({ current, onNew, onMenu }: { current: string | null; onNew: () => void; onMenu?: () => void }) {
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
        {onMenu && <RoundButton icon="burger" label={t.menu} onPress={onMenu} hook="burger" />}
        <Text accessibilityRole="header" numberOfLines={1} style={cjk(700, 24, { color: th.ink, flex: 1, letterSpacing: lang === "zh" ? 0 : -0.4, lineHeight: 36 })}>{t.chats.title}</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <RoundButton icon="search" label={t.chats.searchAll} onPress={() => setQ("")} hook="chatsearch" />
          <RoundButton icon="plus" label={t.chats.newChat} onPress={onNew} hook="newchat" />
        </View>
      </View>
      <Rows current={current} pad={phone ? 2 : 0} />
    </>
  )
}

/** pictures only, with the number of open to-dos on them */
export function ChatStrip({ current, onNew, onSearch }: { current: string | null; onNew: () => void; onSearch: () => void }) {
  const { t } = useT()
  const top = useSafeAreaInsets().top
  return (
    <>
      <View style={{ paddingTop: top + 16, alignItems: "center", gap: 8, marginBottom: 12 }}>
        <RoundButton icon="search" label={t.chats.searchAll} onPress={onSearch} hook="chatsearch" />
      </View>
      <Rows current={current} strip pad={0} />
      <View style={{ paddingVertical: 20, alignItems: "center" }}><RoundButton icon="plus" label={t.chats.newChat} onPress={onNew} hook="newchat" /></View>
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
