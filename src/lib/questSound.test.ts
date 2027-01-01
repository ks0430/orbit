import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { stepSound } from "./quests"

const kept: Record<string, string | null> = {}
vi.mock("./prefs", () => ({ prefs: { peek: (k: string) => kept[k] ?? null, set: (k: string, v: string | null) => { kept[k] = v } } }))

let played: string[] = [], made = 0, fetched: string[] = []
const settle = () => new Promise((r) => setTimeout(r, 5))
class Context {
  state = "running"; destination = {}
  constructor() { made++ }
  resume = async () => {}
  decodeAudioData = async (d: ArrayBuffer) => ({ name: new TextDecoder().decode(d) })
  createBufferSource() { const x = { buffer: null as null | { name: string }, connect() {}, start() { played.push(x.buffer!.name) } }; return x }
}
const good = async (u: string) => { fetched.push(u); return { ok: true, arrayBuffer: async () => new TextEncoder().encode(u).buffer } }
const fresh = async () => { vi.resetModules(); return import("./questSound.web") }
beforeEach(() => {
  played = []; made = 0; fetched = []; delete kept.sounds
  vi.stubGlobal("AudioContext", Context); vi.stubGlobal("fetch", good); vi.stubGlobal("window", new EventTarget())
})
afterEach(() => vi.unstubAllGlobals())

it("steps rise, then stay on the third", () => {
  expect([1, 2, 3, 4, 9].map(stepSound)).toEqual(["step1", "step2", "step3", "step3", "step3"])
})
it("fetches when a book opens, sounds only after a press", async () => {
  const q = await fresh()
  expect(fetched).toEqual([])
  const end = q.soundsReady()
  expect(fetched).toHaveLength(6); expect(made).toBe(0)
  window.dispatchEvent(new Event("pointerup")); expect(made).toBe(1)
  q.play("done"); q.play("next"); await settle()
  expect(played).toEqual(["/sounds/done.mp3", "/sounds/next.mp3"]); expect(fetched).toHaveLength(6)
  end()
})
it("switched off: nothing is fetched or heard, and it is remembered", async () => {
  let q = await fresh()
  q.setSounds(false); expect(kept.sounds).toBe("0")
  q = await fresh()
  q.soundsReady()(); q.play("open"); await settle()
  expect([played, fetched, made]).toEqual([[], [], 0])
  q.setSounds(true); expect(kept.sounds).toBe(null)
  q.play("open"); await settle(); expect(played).toEqual(["/sounds/open.mp3"])
})
it("a failed load, a browser that refuses or has no sound: silent, no error", async () => {
  vi.stubGlobal("fetch", async () => { throw new Error("offline") })
  let q = await fresh(); q.soundsReady(); q.play("open"); await settle()
  vi.stubGlobal("fetch", async () => ({ ok: false, status: 404 }))
  q = await fresh(); q.play("open"); await settle()
  vi.stubGlobal("fetch", good)
  vi.stubGlobal("AudioContext", class extends Context { state = "suspended"; resume = async () => { throw new Error("NotAllowedError") } })
  q = await fresh(); q.play("open"); await settle()
  vi.stubGlobal("AudioContext", class { constructor() { throw new Error("no device") } })
  q = await fresh(); q.play("open")
  vi.stubGlobal("AudioContext", undefined)
  q = await fresh(); q.play("open"); await settle()
  expect(played).toEqual([])
})
