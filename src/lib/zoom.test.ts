import { describe, expect, it } from "vitest"
import { clampK, clampZoom, FIT, fitted, percent, pinchOf, step, wheelFactor, zoomAt, zoomed } from "./zoom"

describe("zoom", () => {
  it("keeps the size within fitted and 5x", () => {
    expect(clampK(0.5)).toBe(1)
    expect(clampK(9)).toBe(5)
    expect(clampK(NaN)).toBe(1)
    expect(clampK(2.5)).toBe(2.5)
  })

  it("fits the picture in the room (contain)", () => {
    expect(fitted(800, 600, 1600, 1000)).toEqual({ w: 800, h: 500 })
    expect(fitted(800, 600, 1000, 2000)).toEqual({ w: 300, h: 600 })
    expect(fitted(800, 600)).toEqual({ w: 800, h: 600 })
    expect(fitted(0, 600, 10, 10)).toEqual({ w: 0, h: 0 })
  })

  it("zooms around a point: the spot under the cursor stays under it", () => {
    const z = zoomAt(FIT, 2, 100, -50)
    expect(z).toEqual({ k: 2, x: -100, y: 50 })
    // the content point under (100, -50) before: (100 - 0) / 1 = 100; after: 100 * 2 + (-100) = 100
    const back = zoomAt(z, 1, 100, -50)
    expect(back.k).toBe(1)
    expect(back.x).toBeCloseTo(0)
    expect(back.y).toBeCloseTo(0)
    expect(zoomAt(FIT, 2, 0, 0)).toEqual({ k: 2, x: 0, y: 0 })
    expect(zoomAt(FIT, 20, 0, 0).k).toBe(5)
  })

  it("clamps panning so the picture can't be lost", () => {
    const pic = { w: 800, h: 500 }
    // 2x: 1600 x 1000 in an 800 x 600 room → may move 400 sideways, 200 up or down
    expect(clampZoom({ k: 2, x: 999, y: -999 }, 800, 600, pic)).toEqual({ k: 2, x: 400, y: -200 })
    expect(clampZoom({ k: 2, x: -30, y: 10 }, 800, 600, pic)).toEqual({ k: 2, x: -30, y: 10 })
    // 1.1x: 550 high in a 600 room → stays in the middle up and down
    expect(clampZoom({ k: 1.1, x: 0, y: 40 }, 800, 600, pic).y).toBe(0)
    // fitted: no moving at all
    expect(clampZoom({ k: 1, x: 50, y: 50 }, 800, 600, pic)).toEqual(FIT)
    expect(clampZoom({ k: 0.4, x: 50, y: 50 }, 800, 600, pic)).toEqual(FIT)
    expect(clampZoom({ k: 9, x: 0, y: 0 }, 800, 600, pic).k).toBe(5)
  })

  it("steps up and down", () => {
    expect(step(1, 1)).toBe(1.5)
    expect(step(1.7, 1)).toBe(2)
    expect(step(5, 1)).toBe(5)
    expect(step(2, -1)).toBe(1.5)
    expect(step(1.2, -1)).toBe(1)
    expect(step(1, -1)).toBe(1)
  })

  it("turns the wheel into a factor (in = up)", () => {
    expect(wheelFactor(-100, 0, false)).toBeGreaterThan(1)
    expect(wheelFactor(100, 0, false)).toBeLessThan(1)
    expect(wheelFactor(-3, 1, false)).toBeCloseTo(wheelFactor(-120, 0, false))
    expect(wheelFactor(-10, 0, true)).toBeCloseTo(Math.exp(0.1))
    expect(wheelFactor(-1e6, 0, false)).toBeCloseTo(Math.exp(0.6))
  })

  it("says zoomed, percent and a pinch", () => {
    expect(zoomed(FIT)).toBe(false)
    expect(zoomed({ k: 1.005, x: 0, y: 0 })).toBe(false)
    expect(zoomed({ k: 1.5, x: 0, y: 0 })).toBe(true)
    expect(percent(2.5)).toBe("250%")
    expect(pinchOf({ x: 0, y: 0 }, { x: 30, y: 40 })).toEqual({ d: 50, x: 15, y: 20 })
  })
})
