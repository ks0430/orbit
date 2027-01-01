/** /chats: on a phone the list of chats; beside the list on a wide screen "Me", the chat with every note (EV0-142) */
import { Redirect, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Keyboard } from "react-native"
import { LISTS, ME, TUCKED_PATH } from "../../lib/chats"
import { calendarPath } from "../../lib/chatsPref"
import { initialAllView, initialDayView } from "../../lib/dayView"
import { prefs } from "../../lib/prefs"
import { openPage, stay } from "../../lib/webHistory"
import { ChatList } from "../../ui/chats/ChatList"
import { ChatPane } from "../../ui/chats/ChatPane"
import { useChats } from "../../ui/chats/ChatsData"
import { useChatsPage } from "../../ui/chats/page"
import { usePhone } from "../../ui/compact"
import { Drawer } from "../../ui/Drawer"
import { Menu } from "../../ui/Menu"
import { Screen } from "../../ui/Screen"

export default function Chats() {
  const phone = usePhone()
  const { row } = useChats()
  const { width } = useChatsPage()
  const { list } = useLocalSearchParams<{ list?: string }>()
  if (phone) return list === LISTS.tucked ? <Redirect href={stay(TUCKED_PATH) as never} /> : <PhoneList />
  const me = row(ME)
  return me ? <ChatPane key={ME} chat={me.chat} width={width} onEdit={() => {}} /> : null
}

function PhoneList() {
  const { edit } = useChatsPage()
  const [side, setSide] = useState(false), [settings, setSettings] = useState(false)
  const view = initialDayView(null, prefs.peek("dayView"), null), allView = initialAllView(prefs.peek("allView"))
  return (
    <Screen balls="plain">
      <ChatList current={null} onNew={() => edit("")} onMenu={() => { Keyboard.dismiss(); setSide(true) }} />
      <Drawer open={side} onClose={() => setSide(false)} scope={null} onSpan={(k) => openPage(calendarPath(k))} view={view} onView={(v) => prefs.set("dayView", v)} allView={allView} onAllView={(v) => prefs.set("allView", v)}
        onSettings={() => setSettings(true)} onSaved={(id) => openPage(id ? `/?saved=${encodeURIComponent(id)}` : calendarPath("day"))} />
      <Menu open={settings} onClose={() => setSettings(false)} only="settings" />
    </Screen>
  )
}
