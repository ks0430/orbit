/** the Chats look (EV0-142): on or off, kept on this device (pref "chats" = "1"); off until turned on. On, a bare "/"
 *  opens the chats, and the calendar pages are reached from the side bar or the menu */
import { useEffect, useSyncExternalStore } from "react"
import { prefs } from "./prefs"

/** the web reads it at once, so the first frame is the right page; the apps a moment later (null until then) */
let on: boolean | null = typeof localStorage === "undefined" ? null : prefs.peek("chats") === "1"
let asked = false
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
const ask = () => {
  if (asked || on != null) return
  asked = true
  const got = (v: boolean) => { if (on == null) { on = v; tell() } }
  prefs.get("chats").then((v) => got(v === "1"), () => got(false))
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function setChats(v: boolean) {
  on = v
  prefs.set("chats", v ? "1" : null)
  tell()
}
/** is the look on? null = not read yet (the apps, for a moment) */
export function useChatsLook(): boolean | null {
  useEffect(ask, [])
  return useSyncExternalStore(subscribe, () => on, () => false)
}
/** the same outside React (an address to go to) */
export const chatsOn = () => on === true
