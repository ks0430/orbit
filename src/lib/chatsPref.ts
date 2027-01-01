/** the Chats look (EV0-142): on or off, kept on this device (pref "chats" = "1"); off until turned on. On, a bare "/"
 *  opens the chats, and the calendar pages are reached from the side bar or the menu */
import { useEffect, useSyncExternalStore } from "react"
import { pageQuery, type Params } from "./pageUrl"
import { prefs } from "./prefs"

/** the web reads it at once, so the first frame is the right page; the apps a moment later (null until then) */
let on: boolean | null = typeof localStorage === "undefined" ? null : prefs.peek("chats") === "1"
let asked = false
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
function ask() {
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

// ---- "Me" tucked away (EV0-144) ----
/** "Me" is no row of the store (an older app would show one as a saved view), so this is kept on this device like the look
 *  itself (pref "meTucked" = "1") */
let meIn = typeof localStorage === "undefined" ? false : prefs.peek("meTucked") === "1"
if (typeof localStorage === "undefined") prefs.get("meTucked").then((v) => { if (v === "1") { meIn = true; tell() } }, () => {})
export function setMeTucked(v: boolean) {
  meIn = v
  prefs.set("meTucked", v ? "1" : null)
  tell()
}
export const useMeTucked = (): boolean => useSyncExternalStore(subscribe, () => meIn, () => false)

// ---- the calendar's address ----
let place = ""
/** the calendar says what it shows, so the side bar's Calendar leads back to it */
export const calendarIs = (q: Params) => { place = pageQuery(q) }
/** the calendar pages' address. While the look is on a bare "/" opens the chats, so Day is named; `span` = that one, else
 *  as it was left (Files has its own place in the side bar: not that) */
export function calendarPath(span?: string): string {
  if (on !== true) return !span || span === "day" ? "/" : `/?scope=${span}`
  if (span) return `/?scope=${span}`
  const files = /(^|&)scope=files(&|$)/.test(place)
  return place && !files ? `/?${/(^|&)scope=/.test(place) ? "" : "scope=day&"}${place}` : "/?scope=day"
}
if (on == null) ask()
