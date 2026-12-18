import { describe, expect, it } from "vitest"
import type { Note } from "./notes"
import { asSheet, keepOrder, staysPut, trayTags, stripTop } from "./tray"

const n = (body: string, status?: Note["status"]): Note => ({ id: "a", body, created: 1, updated: 1, ...(status ? { status } : {}) })

describe("a sheet or the strip?", () => {
  it("phones get the sheet; a wide browser window keeps the strip", () => {
    expect(asSheet(true, "web")).toBe(true)
    expect(asSheet(false, "web")).toBe(false)
  })
  it("the apps always get the sheet, a tablet too", () => {
    expect(asSheet(true, "android")).toBe(true)
    expect(asSheet(false, "android")).toBe(true)
    expect(asSheet(false, "ios")).toBe(true)
  })
})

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

describe("where the options pop up", () => {
  const H = 96, GAP = 10
  it("stays above the writing box while that does not cover the note", () => {
    expect(stripTop(100, 180, 640, H, GAP)).toBe(null)
    expect(stripTop(400, 520, 640, H, GAP)).toBe(null)
  })
  it("stands right above a note it would cover, when there is room", () => {
    expect(stripTop(536, 605, 640, H, GAP)).toBe(536 - H - 8)
    expect(stripTop(500, 560, 640, H, GAP)).toBe(500 - H - 8)
  })
  it("keeps its place over a note too long to stand above", () => {
    expect(stripTop(20, 900, 640, H, GAP)).toBe(null)
    expect(stripTop(-300, 620, 640, H, GAP)).toBe(null)
  })
  it("keeps its place when the note was not measured", () => {
    expect(stripTop(0, 0, 640, H, GAP)).toBe(null)
  })
})
