/** /chats/tucked: "Tucked away" (EV0-144), on a phone a page of its own over the list. On a wide screen the list beside
 *  the chat shows it instead, at /chats?list=tucked. With nothing in it (any more) it leads back to the list */
import { Redirect, router, useFocusEffect, useNavigation } from "expo-router"
import { useCallback } from "react"
import { CHATS, LISTS } from "../../lib/chats"
import { stay, whenStill } from "../../lib/webHistory"
import { ChatList } from "../../ui/chats/ChatList"
import { useChats } from "../../ui/chats/ChatsData"
import { usePhone } from "../../ui/compact"
import { Screen } from "../../ui/Screen"

export default function Tucked() {
  const phone = usePhone()
  const nav = useNavigation()
  const any = useChats().tucked.length > 0
  /** the list is under this page, or (an address opened by itself) takes its place */
  const back = useCallback(() => whenStill(() => ((nav.getState()?.index ?? 0) > 0 ? router.back() : router.replace(stay(CHATS) as never))), [nav])
  useFocusEffect(useCallback(() => { if (phone && !any) back() }, [phone, any, back]))
  if (!phone) return <Redirect href={stay(`${CHATS}?list=${LISTS.tucked}`) as never} />
  return <Screen balls="plain"><ChatList current={null} group onBack={back} /></Screen>
}
