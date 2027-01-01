/** what the chat pages share (EV0-142): the chats with their last note and open to-dos, worked out once for the list, the
 *  strip and the chat itself, and again only when the notes or the views change, a reminder falls due, or the day turns.
 *  Also how one page asks for a note in a chat (a search hit, a reminder's Open): never in the address */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppState } from "react-native"
import { chatOf, chatPath, chatRows, mainRows, meChat, nextTurn, said, tuckedRows, tuckedTodos, type Chat, type ChatRow } from "../../lib/chats"
import { useMeTucked } from "../../lib/chatsPref"
import { useT } from "../../lib/lang"
import { live, tagCounts, type Note } from "../../lib/notes"
import { upTo } from "../../lib/plan"
import { useStore } from "../../lib/store"
import { openOver, openPage } from "../../lib/webHistory"
import { usePhone } from "../compact"

type Ctx = {
  /** every note that is there, in the order said */
  sorted: Note[]
  /** every chat; `main` = those in the list, `tucked` = those in "Tucked away" (EV0-144), `tuckedTodos` = its number */
  rows: ChatRow[]
  main: ChatRow[]
  tucked: ChatRow[]
  tuckedTodos: number
  row: (id: string) => ChatRow | undefined
  /** reminders up to here are due */
  now: number
  /** the tags used last first */
  recent: string[]
  /** opens a chat; with a note: at that note */
  go: (id: string, note?: string) => void
  /** the note asked for in a chat (`n` tells two askings apart) */
  want: { chat: string; note: string; n: number } | null
  wanted: () => void
}
const C = createContext<Ctx | null>(null)
export const useChats = () => useContext(C)!

export function ChatsProvider({ children }: { children: ReactNode }) {
  const s = useStore()
  const { t } = useT()
  const phone = usePhone()
  const sorted = useMemo(() => said(s.notes), [s.notes])
  const [now, setNow] = useState(() => Date.now())
  // the next reminder due, or midnight; and when the app comes back to the front (a timer sleeps with the phone)
  useEffect(() => {
    const k = setTimeout(() => setNow(Date.now()), Math.max(500, nextTurn(sorted, Date.now()) - Date.now() + 50))
    return () => clearTimeout(k)
  }, [sorted, now])
  useEffect(() => {
    const sub = AppState.addEventListener("change", (x) => { if (x === "active") setNow(Date.now()) })
    return () => sub.remove()
  }, [])
  const meTucked = useMeTucked()
  const chats = useMemo((): Chat[] => [meChat(t.chats.me, meTucked), ...s.views.map(chatOf)], [s.views, t, meTucked])
  const rows = useMemo(() => chatRows(sorted, chats), [sorted, chats])
  const lists = useMemo(() => { const tucked = tuckedRows(rows); return { main: mainRows(rows), tucked, tuckedTodos: tuckedTodos(sorted, tucked) } }, [rows, sorted])
  const byId = useMemo(() => new Map(rows.map((r) => [r.chat.id, r])), [rows])
  const recent = useMemo(() => {
    const all = live(s.notes), used = new Map(tagCounts(upTo(all, now)).map((x) => [x.tag.toLowerCase(), x.last]))
    const last = (x: string) => used.get(x.toLowerCase()) ?? 0
    return tagCounts(all).map((x) => x.tag).sort((a, b) => last(b) - last(a))
  }, [s.notes, now])
  const [want, setWant] = useState<Ctx["want"]>(null)
  const seq = useRef(0)
  const go = useCallback((id: string, note?: string) => {
    if (note) setWant({ chat: id, note, n: ++seq.current })
    // a phone opens the chat over the list; beside the list it takes the last one's place (web: both are a step of Back)
    ;(phone ? openOver : openPage)(chatPath(id))
  }, [phone])
  const wanted = useCallback(() => setWant(null), [])
  const value = useMemo(() => ({ sorted, rows, ...lists, row: (id: string) => byId.get(id), now, recent, go, want, wanted }), [sorted, rows, lists, byId, now, recent, go, want, wanted])
  return <C.Provider value={value}>{children}</C.Provider>
}

