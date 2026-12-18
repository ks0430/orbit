import { describe, expect, it } from "vitest"
import { drag, hintAt, onLetters, PULL, pull, release, STILL, strayed } from "./swipe"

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
  it("with the long press chosen a swipe left is nothing; right is still done", () => {
    expect(release(-PULL - 30, true)).toBeNull()
    expect(release(PULL, true)).toBe("done")
    expect(release(10, true)).toBeNull()
  })
})

describe("a long press on a note", () => {
  it("ends when the finger leaves its spot", () => {
    expect(strayed(0, 0)).toBe(false)
    expect(strayed(5, -5)).toBe(false)
    expect(strayed(STILL + 1, 0)).toBe(true)
    expect(strayed(-6, 6)).toBe(true)
  })
  // a paragraph 400 wide with two lines: a full one and a short one
  const lines = [{ left: 100, right: 500, top: 10, bottom: 29 }, { left: 100, right: 180, top: 33, bottom: 52 }]
  it("is on the words only where there are letters", () => {
    expect(onLetters(300, 20, lines)).toBe(true)
    expect(onLetters(150, 40, lines)).toBe(true)
    expect(onLetters(300, 40, lines)).toBe(false) // the blank space after the short line
    expect(onLetters(60, 20, lines)).toBe(false) // left of the text: the time, the line of dots
    expect(onLetters(300, 80, lines)).toBe(false) // under the last line
  })
  it("counts the gap between two lines and a hair beside a letter as words", () => {
    expect(onLetters(150, 31, lines)).toBe(true)
    expect(onLetters(182, 40, lines)).toBe(true)
    expect(onLetters(190, 40, lines)).toBe(false)
  })
  it("takes no notice of empty boxes", () => {
    expect(onLetters(100, 20, [{ left: 100, right: 100, top: 10, bottom: 29 }])).toBe(false)
    expect(onLetters(100, 20, [])).toBe(false)
  })
})
