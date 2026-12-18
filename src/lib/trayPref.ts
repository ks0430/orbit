/** how a note's options open (pref "trayOpen", on this device): "press" = a long press on an empty part of the note, and
 *  a swipe left does nothing (the usual way since 18 Dec 2026); "swipe" = swipe the note left (drag it left with a
 *  mouse). The "…" beside a note under the mouse opens them either way. */
import { useEffect, useSyncExternalStore } from "react"
import { prefs } from "./prefs"

export const TRAY_OPENS = ["swipe", "press"] as const
export type TrayOpen = (typeof TRAY_OPENS)[number]
/** a saved value → a valid choice */
export const parseTrayOpen = (v: string | null | undefined): TrayOpen => (v === "swipe" ? "swipe" : "press")

let how: TrayOpen = "press", asked = false
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
const ask = () => {
  if (asked) return
  asked = true
  prefs.get("trayOpen").then((v) => { const x = parseTrayOpen(v); if (x !== how) { how = x; tell() } }).catch(() => {})
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function setTrayOpen(v: TrayOpen) {
  asked = true
  how = v
  prefs.set("trayOpen", v === "press" ? null : v)
  tell()
}
/** the choice ("press" until the saved one is read) */
export function useTrayOpen(): TrayOpen {
  useEffect(ask, [])
  return useSyncExternalStore(subscribe, () => how, () => "press" as const)
}
