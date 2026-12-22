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
  it("the latest place wins", () => {
    keepPlace("files", { y: 10, sig: "a" })
    keepPlace("files", { y: 30, sig: "b" })
    expect(keptPlace("files", "a")).toBeNull()
    expect(keptPlace("files", "b")?.y).toBe(30)
  })
})
