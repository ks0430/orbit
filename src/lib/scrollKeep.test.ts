import { beforeEach, describe, expect, it } from "vitest"
import { forgetPlaces, keepPlace, keptPlace } from "./scrollKeep"

describe("scrollKeep (EV0-119)", () => {
  beforeEach(forgetPlaces)
  it("gives back the place under the same filter", () => {
    keepPlace("all:list", { y: 1200, sig: "a", more: 120 })
    expect(keptPlace("all:list", "a")).toEqual({ y: 1200, sig: "a", more: 120 })
  })
  it("a different filter or page: nothing", () => {
    keepPlace("all:list", { y: 1200, sig: "a" })
    expect(keptPlace("all:list", "b")).toBeNull()
    expect(keptPlace("week:2026-12-14", "a")).toBeNull()
  })
  it("the apps: the latest place wins", () => {
    keepPlace("files", { y: 10, sig: "a" })
    keepPlace("files", { y: 30, sig: "b" })
    expect(keptPlace("files", "a")).toBeNull()
    expect(keptPlace("files", "b")?.y).toBe(30)
  })
  it("web: each filter has its own place, the latest one under it (EV0-141)", () => {
    keepPlace("files", { y: 10, sig: "a" }, 20)
    keepPlace("files", { y: 30, sig: "b" }, 20)
    keepPlace("files", { y: 20, sig: "a" }, 20)
    expect(keptPlace("files", "a")?.y).toBe(20)
    expect(keptPlace("files", "b")?.y).toBe(30)
  })
  it("not without end: the filter longest not seen goes", () => {
    for (let i = 0; i < 25; i++) keepPlace("files", { y: i, sig: `f${i}` }, 20)
    expect(keptPlace("files", "f0")).toBeNull()
    expect(keptPlace("files", "f24")?.y).toBe(24)
  })
})
