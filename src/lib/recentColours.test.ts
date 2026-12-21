import { describe, expect, it, vi } from "vitest"

vi.mock("./prefs", () => ({ prefs: { get: async () => null, set: () => {}, peek: () => null } }))
import { parseRecent, pushRecent, RECENT_MAX } from "./recentColours"

describe("recent custom colours", () => {
  it("parses a saved list, dropping junk and repeats", () => {
    expect(parseRecent(null)).toEqual([])
    expect(parseRecent("not json")).toEqual([])
    expect(parseRecent('{"a":1}')).toEqual([])
    expect(parseRecent('["#5b7be8","red","5B7BE8","#2F6B5A",3]')).toEqual(["#5B7BE8", "#2F6B5A"])
    expect(parseRecent(JSON.stringify(["#000001", "#000002", "#000003", "#000004", "#000005", "#000006"]))).toHaveLength(RECENT_MAX)
  })
  it("puts the newest first, once, and keeps five", () => {
    let l: string[] = []
    for (const c of ["#111111", "#222222", "#333333"]) l = pushRecent(l, c)
    expect(l).toEqual(["#333333", "#222222", "#111111"])
    l = pushRecent(l, "#111111")
    expect(l).toEqual(["#111111", "#333333", "#222222"])
    for (const c of ["#444444", "#555555", "#666666"]) l = pushRecent(l, c)
    expect(l).toEqual(["#666666", "#555555", "#444444", "#111111", "#333333"])
    expect(pushRecent(l, "nope")).toBe(l)
    // the same picking, adjusted: its entry is swapped, the others stay
    expect(pushRecent(["#AAAAAA", "#111111"], "#ABABAB", "#AAAAAA")).toEqual(["#ABABAB", "#111111"])
  })
})
