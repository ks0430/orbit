/** what can be done with a chat (EV0-142, EV0-144): kept at the top, tucked away or moved back, deleted. The chat's own
 *  "…" and its edit page use the same, and here is the menu a row opens when it is held (web: a right-click too) */
import { useEffect, useRef, useState } from "react"
import { Platform, useWindowDimensions, type ViewInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { Chat } from "../../lib/chats"
import { setMeTucked } from "../../lib/chatsPref"
import { useT } from "../../lib/lang"
import { prefs } from "../../lib/prefs"
import { useStore } from "../../lib/store"
import { useViews } from "../../lib/viewState"
import { eatClick } from "../AllView"
import { usePhone } from "../compact"
import { PickMenu, type PickItem } from "../Menu"
import { useToast } from "../Toast"
import { useChatsPage } from "./page"

const web = Platform.OS === "web"

export function useChatActions() {
  const { t } = useT()
  const s = useStore(), vs = useViews(), toast = useToast()
  const tuck = (chat: Chat, on: boolean) => {
    const put = (tucked: boolean) => (chat.me ? setMeTucked(tucked) : vs.update(chat.id, tucked ? { tucked } : { tucked, pinned: chat.pinned }))
    put(on)
    toast((on ? t.chats.didTuck : t.chats.didUntuck)(chat.name), () => put(!on))
  }
  const pin = (chat: Chat) => {
    vs.update(chat.id, { pinned: !chat.pinned })
    if (chat.tucked) toast(t.chats.didUntuck(chat.name), () => vs.update(chat.id, { tucked: true })) // it has left the group
  }
  const remove = (id: string) => {
    const was = vs.views.find((v) => v.id === id)
    if (!was) return
    vs.remove(id)
    prefs.set(`chat:${id}`, null) // what was begun there goes too
    toast(t.chats.deleted(was.name), () => s.putViews([{ ...was, updated: Date.now() }]))
  }
  return { tuck, pin, remove }
}

/** the two that every chat's menu has (Me: only the second) */
export function useChatItems(): (chat: Chat) => (PickItem & { go: () => void })[] {
  const { t } = useT()
  const a = useChatActions()
  return (chat) => [
    ...(chat.me ? [] : [{ key: "pin", label: chat.pinned ? t.chats.unpin : t.chats.keepTop, icon: "pin" as const, on: false, go: () => a.pin(chat) }]),
    { key: "tuck", label: chat.tucked ? t.chats.untuck : t.chats.tuck, icon: chat.tucked ? "up" : "tuck", on: false, go: () => a.tuck(chat, !chat.tucked) },
  ]
}

/** a menu's choice: in the apps its modal must be gone first */
export const afterMenu = (f: () => void) => { if (web) f(); else setTimeout(f, 350) }

/** where a row was held: its box in the window, and the mouse when it was a right-click */
export type Held = { chat: Chat; x: number; y: number; w: number; h: number; mouse?: { x: number; y: number } }

/** a row that is held, or right-clicked (the keyboard's menu key is that too): `open` with its place. `title` = its tooltip */
export function useHeld(chat: Chat, open: (h: Held) => void, title?: string) {
  const me = useRef<ViewInstance>(null)
  const at = useRef(0) // a phone's browser sends its own "contextmenu" after the long press: one menu is enough
  const show = (mouse?: Held["mouse"]) => {
    if (Date.now() - at.current < 1000) return
    at.current = Date.now()
    me.current?.measureInWindow((x, y, w, h) => open({ chat, x, y, w, h, mouse }))
  }
  const last = useRef(show)
  last.current = show
  useEffect(() => {
    const el = me.current as unknown as HTMLElement | null
    if (!web || !el?.addEventListener) return
    const menu = (e: MouseEvent) => { e.preventDefault(); last.current(e.button === 2 ? { x: e.clientX, y: e.clientY } : undefined) }
    el.addEventListener("contextmenu", menu)
    return () => el.removeEventListener("contextmenu", menu)
  }, [])
  useEffect(() => { if (web && title) (me.current as unknown as HTMLElement | null)?.setAttribute?.("title", title) }, [title])
  return { ref: me, delayLongPress: 450, onLongPress: () => { eatClick(); last.current() } }
}

const W = 230, PAD = 16
/** the menu of the row that is held: under it (beside it on the strip), or at the mouse; above when there is no room */
export function HeldMenu({ held, strip, onClose }: { held: Held | null; strip?: boolean; onClose: () => void }) {
  const { t } = useT()
  const { width: winW, height: winH } = useWindowDimensions()
  const inset = useSafeAreaInsets()
  const line = usePhone() ? 44 : 40
  const { edit } = useChatsPage()
  const a = useChatActions(), items = useChatItems()
  const [last, setLast] = useState(held) // what it showed stays while it goes
  if (held && held !== last) setLast(held)
  const h = held ?? last
  if (!h) return null
  const { chat, mouse } = h
  const list = [...items(chat), ...(chat.me ? [] : [
    { key: "edit", label: t.chats.editChat, icon: "edit" as const, on: false, go: () => edit(chat.id) },
    { key: "delete", label: t.chats.remove, icon: "trash" as const, on: false, danger: true, go: () => a.remove(chat.id) },
  ])]
  const high = list.length * line + PAD * 1.4, end = winH - inset.bottom - 8
  const under = mouse ? mouse.y + 2 : strip ? h.y : h.y + h.h + 4
  const fits = under + high <= end
  const top = Math.max(inset.top + 8, fits ? under : mouse || strip ? end - high : h.y - high - 4)
  const left = Math.min(mouse ? mouse.x + 2 : strip ? h.x + h.w + 4 : h.x + 74, winW - W - 8)
  return <PickMenu open={!!held} onClose={onClose} at={{ top, left }} origin={fits ? "top left" : "bottom left"} line={line} items={list} width={W} onPick={(k) => { const f = list.find((x) => x.key === k)?.go; if (f) afterMenu(f) }} />
}
