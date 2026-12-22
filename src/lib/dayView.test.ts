import { describe, expect, it } from "vitest"
import { initialAllView, initialDayView, isDayView } from "./dayView"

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

describe("initialAllView (EV0-116)", () => {
  it("opens Coming up unless List was picked", () => {
    expect(initialAllView(null)).toBe("coming")
    expect(initialAllView("coming")).toBe("coming")
    expect(initialAllView("list")).toBe("list")
    expect(initialAllView("tags")).toBe("coming")
  })
})
