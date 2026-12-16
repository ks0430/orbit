import { describe, expect, it } from "vitest"
import { drag, hintAt, PULL, pull, release } from "./swipe"

describe("swiping a note", () => {
  it("follows the finger up to the threshold, then resists", () => {
    expect(pull(30)).toBe(30)
    expect(pull(-PULL)).toBe(-PULL)
    expect(pull(120)).toBeGreaterThan(PULL)
    expect(pull(120)).toBeLessThan(70)
    expect(pull(-1000)).toBeGreaterThan(-70)
  })
  it("left opens the tray, right is done, short of it nothing", () => {
    expect(release(-PULL)).toBe("tray")
    expect(release(PULL + 20)).toBe("done")
    expect(release(-PULL + 1)).toBeNull()
    expect(release(20)).toBeNull()
  })
  it("puts the hint in the middle, or by the finger on a tall note", () => {
    expect(hintAt(90, 60)).toBe(30)
    expect(hintAt(300, 700)).toBe(300)
    expect(hintAt(2, 700)).toBe(18)
    expect(hintAt(699, 700)).toBe(682)
  })
  it("the mouse: left pulls the note, any other way or after a rest it selects text", () => {
    expect(drag(-5, 1, 50)).toBe("wait")
    expect(drag(-16, 3, 120)).toBe("note")
    expect(drag(16, 3, 120)).toBe("text")
    expect(drag(-10, 14, 120)).toBe("text")
    expect(drag(-16, 0, 900)).toBe("text")
  })
})
