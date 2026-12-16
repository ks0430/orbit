import { describe, expect, it } from "vitest"
import type { Note } from "./notes"
import { keepOrder, staysPut, trayTags } from "./tray"

const n = (body: string, status?: Note["status"]): Note => ({ id: "a", body, created: 1, updated: 1, ...(status ? { status } : {}) })

describe("the tray's tags", () => {
  it("has the note's own first, then the recent ones, each once", () => {
    expect(trayTags(["work"], ["Orbit", "Work", "travel"])).toEqual(["work", "Orbit", "travel"])
    expect(trayTags(["a", "b", "c"], ["d"], 2)).toEqual(["a", "b", "c"])
    expect(trayTags([], ["a", "b", "c"], 2)).toEqual(["a", "b"])
  })
  it("keeps its order while open; a new tag joins at the end", () => {
    const shown = ["work", "Orbit"]
    expect(keepOrder(shown, ["orbit", "WORK"])).toBe(shown)
    expect(keepOrder(shown, ["Orbit", "new"])).toEqual(["work", "Orbit", "new"])
  })
})

describe("does a change move the note away from the open tray?", () => {
  const list = { key: "a" }, work = { key: "tag:work|a", group: "work" }, none = { key: "tag:|a", group: null }
  it("List, Sessions, Chat: only when the filter no longer matches", () => {
    expect(staysPut(n("x #work"), n("x #work", "done"), list, [])).toBe(true)
    expect(staysPut(n("x #work"), n("x"), list, [])).toBe(true)
    expect(staysPut(n("x #work"), n("x"), list, ["Work"])).toBe(false)
  })
  it("Tags: when it leaves the group or moves to / from the finished ones", () => {
    expect(staysPut(n("x #work"), n("x #work #b"), work, [])).toBe(true)
    expect(staysPut(n("x #work"), n("x"), work, [])).toBe(false)
    expect(staysPut(n("x"), n("x #work"), none, [])).toBe(false)
    expect(staysPut(n("x #work", "todo"), n("x #work", "doing"), work, [])).toBe(true)
    expect(staysPut(n("x #work", "todo"), n("x #work", "done"), work, [])).toBe(false)
    expect(staysPut(n("x #work", "done"), n("x #work"), work, [])).toBe(false)
  })
})
