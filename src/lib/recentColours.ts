/** the custom colours picked last (pref "recentColours", on this device, newest first, at most 5): the colour picker
 *  shows them under its hex field to pick again with one tap */
import { useEffect, useSyncExternalStore } from "react"
import { normalizeHex } from "./colour"
import { prefs } from "./prefs"

export const RECENT_MAX = 5
/** a saved value → a clean list (valid #RRGGBB, no repeats, at most RECENT_MAX) */
export function parseRecent(v: string | null | undefined): string[] {
  let a: unknown
  try { a = JSON.parse(v ?? "[]") } catch { return [] }
  if (!Array.isArray(a)) return []
  const out: string[] = []
  for (const x of a) { const n = typeof x === "string" ? normalizeHex(x) : null; if (n && !out.includes(n)) out.push(n) }
  return out.slice(0, RECENT_MAX)
}
/** `hex` to the front (once), the oldest falls off. `replace` = the entry this same picking added a moment ago: it is
 *  swapped for the new one, so adjusting a colour step by step leaves one entry, not five */
export function pushRecent(list: string[], hex: string, replace?: string): string[] {
  const n = normalizeHex(hex)
  if (!n) return list
  return [n, ...list.filter((x) => x !== n && x !== replace)].slice(0, RECENT_MAX)
}

let list: string[] = parseRecent(prefs.peek?.("recentColours")), asked = false
const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())
const ask = () => {
  if (asked) return
  asked = true
  prefs.get("recentColours").then((v) => { list = parseRecent(v); tell() }).catch(() => {})
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function addRecentColour(hex: string, replace?: string) {
  asked = true
  const next = pushRecent(list, hex, replace)
  if (next === list || next.join() === list.join()) return
  list = next
  prefs.set("recentColours", JSON.stringify(list))
  tell()
}
export function useRecentColours(): string[] {
  useEffect(ask, [])
  return useSyncExternalStore(subscribe, () => list, () => list)
}
