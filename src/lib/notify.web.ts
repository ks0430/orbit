/**
 * Web: a browser notification when an alert rings, while Orbit is open in a tab and the browser allows it. A closed tab
 * rings nothing: the email (api/alerts.py) is the dependable one. The list is looked at every half minute; an alert that
 * rang while the computer slept shows once it wakes (up to 10 minutes late), and each one shows once on this browser.
 * A click on it brings the tab up on the note's day (ui/Alerts: "open").
 */
import { readRingData, ringData, ringText, type Ring } from "./alerts"
import type { Lang } from "./i18n"
import type { Action, Permission, Response } from "./notify"

export type { Action, Permission, Response }

const has = () => typeof window !== "undefined" && "Notification" in window
const state = (): Permission => (!has() ? "none" : Notification.permission === "granted" ? "granted" : Notification.permission === "denied" ? "denied" : "ask")

export async function permission(ask: boolean, _lang: Lang): Promise<Permission> {
  if (!has()) return "none"
  if (ask && Notification.permission === "default") {
    try { await Notification.requestPermission() } catch { /* an old browser: the answer is read below */ }
  }
  return state()
}

const LATE = 10 * 60_000
const SHOWN = "orbit.alertsShown"
let list: { r: Ring; title: string; body: string }[] = []
let timer: ReturnType<typeof setInterval> | null = null
let sink: ((r: Response) => void) | null = null

function shown(): string[] {
  try { return JSON.parse(localStorage.getItem(SHOWN) || "[]") } catch { return [] }
}
function tick() {
  if (state() !== "granted" || !list.length) return
  const now = Date.now(), done = shown()
  for (const { r, title, body } of list) {
    if (r.at > now || r.at < now - LATE || done.includes(r.key)) continue
    done.push(r.key)
    try {
      const n = new Notification(title, { body, tag: r.key, data: ringData(r) })
      n.onclick = () => {
        window.focus()
        n.close()
        const data = readRingData(n.data)
        if (data) sink?.({ action: "open", data, id: r.key })
      }
    } catch { /* a browser that only notifies from a service worker */ }
  }
  try { localStorage.setItem(SHOWN, JSON.stringify(done.slice(-200))) } catch {}
}

/** what is still to ring; looked at every half minute while the page is open */
export async function schedule(rings: readonly Ring[], _key: string, lang: Lang): Promise<void> {
  if (!has()) return
  list = rings.map((r) => ({ r, ...ringText(r.note, r.at, lang) }))
  if (!timer) timer = setInterval(tick, 30_000)
  tick()
}

export function onResponse(f: (r: Response) => void): () => void {
  sink = f
  return () => { if (sink === f) sink = null }
}

export const dismiss = (_id: string) => {}
