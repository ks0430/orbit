import { describe, expect, it, vi } from "vitest"

vi.mock("./prefs", () => ({ prefs: { get: async () => null, set: () => {} } }))
import { parseTrayOpen } from "./trayPref"

describe("how a note's options open", () => {
  it("is a long press unless the swipe was chosen", () => {
    expect(parseTrayOpen(null)).toBe("press")
    expect(parseTrayOpen(undefined)).toBe("press")
    expect(parseTrayOpen("press")).toBe("press")
    expect(parseTrayOpen("hold")).toBe("press")
    expect(parseTrayOpen("swipe")).toBe("swipe")
  })
})
