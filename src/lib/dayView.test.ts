import { describe, expect, it } from "vitest"
import { initialDayView, isDayView } from "./dayView"

describe("day view prefs", () => {
  it("URL param wins when valid", () => {
    expect(initialDayView("chat", "list", null)).toBe("chat")
    expect(initialDayView("sessions", "sessions", "tags")).toBe("sessions")
    expect(initialDayView("tags", null)).toBe("tags")
    expect(initialDayView("bogus", "chat")).toBe("chat")
  })
  it("old Sessions + Tags mode opens as Tags", () => {
    expect(initialDayView(undefined, "sessions", "tags")).toBe("tags")
    expect(initialDayView(undefined, "sessions", "time")).toBe("sessions")
    expect(initialDayView(undefined, "list", "tags")).toBe("list")
  })
  it("falls back to List", () => {
    expect(initialDayView(undefined, null)).toBe("list")
    expect(initialDayView(undefined, "week")).toBe("list")
    expect(isDayView("tags")).toBe(true)
    expect(isDayView("time")).toBe(false)
  })
})
