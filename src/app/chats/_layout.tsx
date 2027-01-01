/** The Chats look (EV0-142): /chats is the list, /chats/<id> one chat ("me" = every note). By the window's width: a phone
 *  has the list and the chat as pages of their own; from 600 on the side bar and the chats stand beside the chat (as
 *  pictures only below 1000). "Tucked away" (EV0-144) is a page on a phone; beside the chat the list turns into it and
 *  the address says so (`?list=`, lib/chats: showsGroup), the chat itself stays. With the look off these addresses lead to the notes page. */
import { Redirect, router, Slot, Stack, useGlobalSearchParams, usePathname } from "expo-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { Platform, View } from "react-native"
import { asList, CHATS, listFor, ME, showsGroup } from "../../lib/chats"
import { calendarPath, useChatsLook } from "../../lib/chatsPref"
import { sayParams, stay, useTakesBack, whenStill } from "../../lib/webHistory"
import { useAlertOpen } from "../../ui/Alerts"
import { useDims } from "../../ui/compact"
import { Background } from "../../ui/Background"
import { ChatEdit } from "../../ui/chats/ChatEdit"
import { ChatList, ChatSearch, ChatStrip } from "../../ui/chats/ChatList"
import { ChatsProvider, useChats } from "../../ui/chats/ChatsData"
import { ChatsPage } from "../../ui/chats/page"
import { Rail, RAIL_W } from "../../ui/chats/Rail"
import { LIST_FROM, paneOf, WIDE_BOX } from "../../ui/chats/tones"
import { Screen } from "../../ui/Screen"
import { useTheme } from "../../ui/ThemeProvider"

export default function ChatsLayout() {
  const on = useChatsLook()
  if (on == null) return <View style={{ flex: 1 }}><Background balls="plain" /></View>
  if (!on) return <Redirect href={stay(calendarPath()) as never} />
  return <ChatsProvider><Pages /></ChatsProvider>
}

function Pages() {
  const { phone, w } = useDims()
  const th = useTheme()
  const { go, row, tucked } = useChats()
  const path = usePathname(), list = asList(useGlobalSearchParams<{ list?: string }>().list)
  const [edit, setEdit] = useState<string | null>(null)
  const [search, setSearch] = useState<string | null>(null)
  const named = w >= LIST_FROM, listW = named ? (w >= WIDE_BOX ? 330 : 320) : 84
  const width = phone ? w : w - RAIL_W - listW
  const id = path.startsWith(`${CHATS}/`) ? decodeURIComponent(path.slice(CHATS.length + 1)) : null

  // ---- the list beside the chat: the chats, or "Tucked away" ----
  const open = id == null ? undefined : row(id), chatIn = !!open?.chat.tucked, any = tucked.length > 0
  const page = `${path} ${list ?? ""}`
  const was = useRef({ page, chatIn, group: false })
  // the open chat was tucked away or moved back: the list stays what it was, and the address says so from now on
  const stays = was.current.page === page && was.current.chatIn !== chatIn && !list
  const group = !phone && (stays ? was.current.group && any : showsGroup(list, chatIn, any))
  const say = stays && open ? listFor(group, chatIn) : undefined
  useEffect(() => {
    if (phone) return
    if (say) return sayParams({ list: say }, false)
    was.current = { page, chatIn, group }
    if (list === "tucked" && !any) sayParams({ list: undefined }, false) // the last one has left it
  }, [phone, say, page, chatIn, group, list, any])
  const turn = (to: boolean) => sayParams({ list: listFor(to, chatIn) }, true)
  useTakesBack((p, q) => {
    const to = asList(q.get("list"))
    if (phone || p !== path || to === list) return false
    router.setParams({ list: to } as never)
    return true
  })
  const value = useMemo(() => ({ edit: setEdit, width, group }), [width, group])
  // a reminder's Open, or a tap on it: its message in "Me"
  useAlertOpen((note) => { setEdit(null); setSearch(null); go(ME, note) })
  const sheet = <ChatEdit id={edit} onClose={() => setEdit(null)} onDone={(made) => { setEdit(null); whenStill(() => go(made)) }} />
  if (phone) return (
    <ChatsPage.Provider value={value}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: th.page } }} />
      {sheet}
    </ChatsPage.Provider>
  )
  const now = id ?? ME
  return (
    <ChatsPage.Provider value={value}>
      <Screen still full balls="plain">
        <View style={{ flex: 1, flexDirection: "row" }}>
          <View style={{ flexDirection: "row", backgroundColor: paneOf(th), borderRightWidth: 1, borderRightColor: th.hair, width: RAIL_W + listW }}>
            <Rail onMe={() => go(ME)} />
            <View style={{ flex: 1, minWidth: 0, paddingRight: named ? 10 : 0, paddingLeft: named ? 2 : 0 }}>
              {named ? <ChatList current={now} group={group} onNew={() => setEdit("")} onGroup={() => turn(true)} onBack={() => turn(false)} />
                : <ChatStrip current={now} group={group} onNew={() => setEdit("")} onSearch={() => setSearch("")} onGroup={() => turn(true)} onBack={() => turn(false)} />}
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={[{ flex: 1 }, search != null && !named && (Platform.OS === "web" ? ({ visibility: "hidden" } as any) : { opacity: 0 })]}><Slot /></View>
            {search != null && !named && <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}><ChatSearch q={search} setQ={setSearch} onClose={() => setSearch(null)} /></View>}
          </View>
        </View>
      </Screen>
      {sheet}
    </ChatsPage.Provider>
  )
}
