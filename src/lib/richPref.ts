/** the "Rich writing box (beta)" switch: web only, off until turned on (pref "richEditor" = "1", on this device) */
import { useEffect, useSyncExternalStore } from "react"
import { Platform } from "react-native"
import { prefs } from "./prefs"

/** the apps keep the plain field: they only get JS updates and must not gain an editor */
export const RICH_OK = Platform.OS === "web"

let on = false, asked = false
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
const ask = () => {
  if (asked || !RICH_OK) return
  asked = true
  prefs.get("richEditor").then((v) => { if ((v === "1") !== on) { on = v === "1"; tell() } }).catch(() => {})
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function setRichEditor(v: boolean) {
  asked = true
  on = v && RICH_OK
  prefs.set("richEditor", on ? "1" : null)
  tell()
}
/** is the switch on? (false until the saved choice is read) */
export function useRichEditor(): boolean {
  useEffect(ask, [])
  return useSyncExternalStore(subscribe, () => on, () => false)
}
