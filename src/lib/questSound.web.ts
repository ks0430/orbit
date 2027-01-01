/** The quest book's sounds on the web (EV0-152): soft bells, public/sounds. Fetched when a book opens, heard only after a
 *  press; on until switched off in Settings (pref "sounds" = "0", this device). Whatever goes wrong, it is only silent */
import { useSyncExternalStore } from "react"
import { prefs } from "./prefs"
import type { Sound } from "./quests"

export const HAS_SOUNDS = true
const ALL: Sound[] = ["open", "step1", "step2", "step3", "done", "next"]
/** a sound that could not start by then is left out: late, it would belong to nothing */
const LATE = 400

let on = prefs.peek("sounds") !== "0"
const subs = new Set<() => void>()
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const useSounds = () => useSyncExternalStore(subscribe, () => on, () => true)
export function setSounds(v: boolean) {
  on = v
  prefs.set("sounds", v ? null : "0")
  subs.forEach((f) => f())
}

let ctx: AudioContext | null = null
const files = new Map<Sound, Promise<ArrayBuffer>>(), heard = new Map<Sound, Promise<AudioBuffer>>()
function file(s: Sound) {
  let f = files.get(s)
  if (!f) {
    f = fetch(`/sounds/${s}.mp3`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer() })
    f.catch(() => files.delete(s)) // asked for again next time
    files.set(s, f)
  }
  return f
}
function buffer(c: AudioContext, s: Sound) {
  let b = heard.get(s)
  if (!b) {
    b = file(s).then((d) => c.decodeAudioData(d.slice(0)))
    b.catch(() => heard.delete(s))
    heard.set(s, b)
  }
  return b
}
/** browsers let a page sound only once it was pressed */
function wake(): AudioContext | null {
  if (!on || typeof AudioContext === "undefined") return null
  try {
    ctx ??= new AudioContext({ latencyHint: "interactive" })
    if (ctx.state !== "running") ctx.resume().catch(() => {})
    return ctx
  } catch { return null }
}

export function soundsReady(): () => void {
  if (!on) return () => {}
  for (const s of ALL) file(s).catch(() => {})
  const pressed = () => { const c = wake(); if (c) for (const s of ALL) buffer(c, s).catch(() => {}) }
  const on_ = ["pointerup", "keydown"] as const
  on_.forEach((k) => window.addEventListener(k, pressed, { capture: true, once: true }))
  return () => on_.forEach((k) => window.removeEventListener(k, pressed, { capture: true }))
}

export function play(s: Sound) {
  const c = wake(), from = Date.now()
  if (!c) return
  const running = c.state === "running" ? null : c.resume()
  Promise.all([buffer(c, s), running]).then(([b]) => {
    if (!on || Date.now() - from > LATE) return
    const x = c.createBufferSource()
    x.buffer = b
    x.connect(c.destination)
    x.start()
  }).catch(() => {})
}
