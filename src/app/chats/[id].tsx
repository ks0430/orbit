/** /chats/<id>: one chat (EV0-142). One that is gone (deleted here or on another device) leads back to the list */
import { router, useLocalSearchParams, useNavigation } from "expo-router"
import { useEffect } from "react"
import { CHATS, LISTS, TUCKED_PATH } from "../../lib/chats"
import { openPage, stay, whenStill } from "../../lib/webHistory"
import { ChatPane } from "../../ui/chats/ChatPane"
import { useChats } from "../../ui/chats/ChatsData"
import { useChatsPage } from "../../ui/chats/page"
import { usePhone } from "../../ui/compact"
import { Screen } from "../../ui/Screen"

export default function ChatPage() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const phone = usePhone()
  const nav = useNavigation()
  const row = useChats().row(id)
  const { edit, width, group } = useChatsPage()
  /** phones: the list (or "Tucked away") is under this page, or (an address opened by itself) takes its place */
  const back = () => whenStill(() => ((nav.getState()?.index ?? 0) > 0 ? router.back() : router.replace(stay(row?.chat.tucked ? TUCKED_PATH : CHATS) as never)))
  const gone = !row
  useEffect(() => { if (gone && nav.isFocused()) { if (phone) back(); else openPage(group ? `${CHATS}?list=${LISTS.tucked}` : CHATS) } }, [gone]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!row) return null
  const pane = <ChatPane key={id} chat={row.chat} width={width} onBack={phone ? back : undefined} onEdit={() => edit(id)} />
  return phone ? <Screen still balls="plain">{pane}</Screen> : pane
}
