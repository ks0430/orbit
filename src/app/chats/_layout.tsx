/** The Chats look (EV0-142): /chats is the list, /chats/<id> one chat ("me" = every note). By the window's width: a phone
 *  has the list and the chat as pages of their own; from 600 on the side bar and the chats stand beside the chat (as
 *  pictures only below 1000). With the look off these addresses lead to the notes page. */
import { Redirect, Slot, Stack, usePathname } from "expo-router"
import { useMemo, useState } from "react"
import { Platform, View } from "react-native"
import { CHATS, ME } from "../../lib/chats"
import { calendarPath, useChatsLook } from "../../lib/chatsPref"
import { stay, whenStill } from "../../lib/webHistory"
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
  const { go } = useChats()
  const path = usePathname()
  const [edit, setEdit] = useState<string | null>(null)
  const [search, setSearch] = useState<string | null>(null)
  const list = w >= LIST_FROM, listW = list ? (w >= WIDE_BOX ? 330 : 320) : 84
  const width = phone ? w : w - RAIL_W - listW
  const value = useMemo(() => ({ edit: setEdit, width }), [width])
  const id = path.startsWith(`${CHATS}/`) ? decodeURIComponent(path.slice(CHATS.length + 1)) : null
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
            <View style={{ flex: 1, minWidth: 0, paddingRight: list ? 10 : 0, paddingLeft: list ? 2 : 0 }}>
              {list ? <ChatList current={now} onNew={() => setEdit("")} /> : <ChatStrip current={now} onNew={() => setEdit("")} onSearch={() => setSearch("")} />}
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={[{ flex: 1 }, search != null && !list && (Platform.OS === "web" ? ({ visibility: "hidden" } as any) : { opacity: 0 })]}><Slot /></View>
            {search != null && !list && <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}><ChatSearch q={search} setQ={setSearch} onClose={() => setSearch(null)} /></View>}
          </View>
        </View>
      </Screen>
      {sheet}
    </ChatsPage.Provider>
  )
}
