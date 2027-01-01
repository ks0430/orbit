import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { filesSession, link } from "./fileLinks"

const asked: string[][] = []
let answer: (() => void)[] = []
beforeEach(() => {
  vi.useFakeTimers()
  asked.length = 0
  answer = []
  Object.assign(filesSession, { mode: "account", token: async () => "t" })
  vi.stubGlobal("fetch", (_: string, o: { body: string }) => new Promise((done) => {
    const ids = JSON.parse(o.body).files.map((f: { id: string }) => f.id)
    asked.push(ids)
    answer.push(() => done({ ok: true, json: async () => ({ links: ids.map((id: string) => ({ url: `u/${id}` })), expires: 3600 }) }))
  }))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); filesSession.mode = "loading" })

it("one call for all that is asked for together; who asks again before the answer waits for the same one", async () => {
  const a = link({ id: "a", name: "a.jpg" }, "thumb"), b = link({ id: "b", name: "b.jpg" }, "thumb")
  await vi.advanceTimersByTimeAsync(50)
  const again = link({ id: "b", name: "b.jpg" }, "thumb")
  await vi.advanceTimersByTimeAsync(50)
  expect(asked).toEqual([["a", "b"]])
  answer[0]()
  expect(await Promise.all([a, b, again])).toEqual(["u/a", "u/b", "u/b"])
  expect(await link({ id: "a", name: "a.jpg" }, "thumb")).toBe("u/a")
  expect(asked.length).toBe(1)
})

it("one that could not be had is asked for anew", async () => {
  vi.stubGlobal("fetch", async () => { asked.push([]); return { ok: false, status: 500 } })
  for (let i = 1; i <= 2; i++) {
    const x = link({ id: "c", name: "c.jpg" }, "thumb")
    await vi.advanceTimersByTimeAsync(50)
    expect(await x).toBeNull()
    expect(asked.length).toBe(i)
  }
})
