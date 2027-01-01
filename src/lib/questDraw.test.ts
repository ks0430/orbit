import { describe, expect, it } from "vitest"
import { drawAhead, drawnSize, onPixels, padFor, past, rollsOn, serves, SOON } from "./questDraw"

const room = { w: 1100, h: 750, pad: 0.3 }, d = { x: 500, y: 300, z: 0.5 }
/** the camera moved by so many px of the screen */
const by = (px: number, py = 0, z = 0.5) => ({ x: d.x + px / z, y: d.y + py / z, z })

describe("when the quest map is drawn anew", () => {
  it("draws nothing for a drag that ends inside the drawing", () => {
    expect(serves(d, by(0), room)).toBe(true)
    expect(serves(d, by(190, -120), room)).toBe(true)
    expect(serves(d, by(205), room)).toBe(false)
    expect(serves(d, by(0, 140), room)).toBe(false)
  })
  it("draws for another zoom, when it rests", () => {
    expect(serves(d, by(0, 0, 0.5005), room)).toBe(true)
    expect(serves(d, by(0, 0, 0.51), room)).toBe(false)
  })
  it("begins before the edge is in sight, and for a drawing that grew soft or too small", () => {
    expect(past(d, by(225), room, SOON)).toBe(false)
    expect(past(d, by(235), room, SOON)).toBe(true)
    expect(past(d, by(0, 0, 1), room, SOON)).toBe(false)
    expect(past(d, by(0, 0, 1.15), room, SOON)).toBe(true)
    expect(past(d, by(0, 0, 0.3), room, SOON)).toBe(true)
  })
  it("draws for where the map is going, if the window is in that drawing", () => {
    const c = by(235), goal = by(440), far = by(900)
    expect(drawAhead(d, c, room, goal)).toBe(goal)
    const a = drawAhead(d, c, room, far)
    expect(a).not.toBe(far)
    expect(a.x).toBeGreaterThan(c.x)
    expect(a.y).toBe(c.y)
  })
  it("a drawing made ahead always has the window in it, whichever way the map moved", () => {
    for (const z of [0.2, 0.5, 1.3]) for (let t = 0; t < 360; t += 15) for (const far of [10, 240, 3000]) {
      const c = by(Math.cos(t) * far, Math.sin(t) * far, z)
      expect(past(drawAhead(d, c, room, null), c, room, SOON)).toBe(false)
    }
  })
  it("rests on whole px of the screen, at the drawing's own zoom", () => {
    for (const density of [1, 2, 3]) {
      const c = onPixels(d, { x: 611.337, y: 250.01, z: 0.5004 }, density)
      expect(c.z).toBe(d.z)
      for (const v of [c.x - d.x, c.y - d.y]) expect(v * d.z * density).toBeCloseTo(Math.round(v * d.z * density), 6)
      expect(Math.abs(c.x - 611.337) * d.z * density).toBeLessThanOrEqual(0.5001)
    }
  })
  it("keeps the picture within a size a tablet can hold", () => {
    expect(padFor(1300, 950, 2)).toBe(0.3)
    expect(padFor(390, 700, 3)).toBe(0.3)
    const big = padFor(2490, 1370, 2)
    expect(big).toBeGreaterThanOrEqual(0.1)
    expect(big).toBeLessThan(0.3)
    const s = drawnSize({ w: 1111, h: 751, pad: 0.3 })
    expect([(s.w - 1111) % 2, (s.h - 751) % 2]).toEqual([0, 0])
  })
  it("knows about how far a flick rolls", () => {
    // as withDecay does it, frame by frame
    let v = 1500, x = 0
    for (let t = 1000 / 60; Math.abs(v) > 1; t += 1000 / 60) { v *= Math.exp(-(1 - 0.994) * t * 0.1); x += (v * (1000 / 60)) / 1000 }
    expect(Math.abs(rollsOn(1500, 0.994) - x)).toBeLessThan(25)
    expect(rollsOn(-1500, 0.994)).toBe(-rollsOn(1500, 0.994))
  })
})
