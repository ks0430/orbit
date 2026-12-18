import { describe, expect, it, vi } from "vitest"

vi.mock("./prefs", () => ({ prefs: { get: async () => null, set: () => {} } }))
import { parseTrayOpen } from "./trayPref"

describe("how a note's options open", () => {
  it("is a swipe unless the long press was chosen", () => {
    expect(parseTrayOpen(null)).toBe("swipe")
    expect(parseTrayOpen(undefined)).toBe("swipe")
    expect(parseTrayOpen("swipe")).toBe("swipe")
    expect(parseTrayOpen("hold")).toBe("swipe")
    expect(parseTrayOpen("press")).toBe("press")
  })
})
