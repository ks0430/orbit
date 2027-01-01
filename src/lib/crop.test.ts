import { describe, expect, it } from "vitest"
import { clampCrop, cropMost, cropRect, sameCrop, slideOf, slideTo, zoomCrop } from "./crop"
import { FIT } from "./zoom"

const wide = { w: 3000, h: 1500 }, tall = { w: 1200, h: 2400 }, tiny = { w: 60, h: 40 }

describe("crop", () => {
  it("starts in the middle, the circle just covered", () => {
    expect(cropRect(FIT, wide)).toEqual({ x: 750, y: 0, side: 1500, out: 720 })
    expect(cropRect(FIT, tall)).toEqual({ x: 0, y: 600, side: 1200, out: 720 })
  })
  it("never enlarges", () => {
    expect(cropRect(FIT, tiny)).toEqual({ x: 10, y: 0, side: 40, out: 40 })
    expect(cropRect({ k: 5, x: 0, y: 0 }, wide)).toEqual({ x: 1350, y: 600, side: 300, out: 300 })
  })
  it("zooms up to 5x, less when the photo has few pixels", () => {
    expect(cropMost(wide)).toBe(5)
    expect(cropMost({ w: 720, h: 720 })).toBe(3)
    expect(cropMost(tiny)).toBe(1)
    expect(clampCrop({ k: 9, x: 0, y: 0 }, wide).k).toBe(5)
    expect(clampCrop({ k: 0.2, x: 0, y: 0 }, wide).k).toBe(1)
    expect(clampCrop({ k: NaN, x: NaN, y: 0 }, wide)).toEqual(FIT)
  })
  it("leaves no part of the circle empty", () => {
    expect(clampCrop({ k: 1, x: 9, y: 9 }, wide)).toEqual({ k: 1, x: 0.5, y: 0 })
    expect(clampCrop({ k: 2, x: -9, y: -9 }, wide)).toEqual({ k: 2, x: -1.5, y: -0.5 })
  })
  it("the photo moved right shows its left part, to the very edge", () => {
    expect(cropRect({ k: 1, x: 9, y: 0 }, wide).x).toBe(0)
    expect(cropRect({ k: 1, x: -9, y: 0 }, wide).x).toBe(1500)
    expect(cropRect({ k: 2, x: -9, y: -9 }, tall)).toMatchObject({ x: 600, y: 1800, side: 600 })
  })
  it("always stays inside the photo, whatever the numbers", () => {
    for (const p of [wide, tall, tiny, { w: 1, h: 1 }, { w: 1001, h: 333 }]) for (const k of [1, 1.37, 2.9, 5]) for (const x of [-3, -0.21, 0, 0.33, 3]) for (const y of [-3, 0.17, 3]) {
      const r = cropRect({ k, x, y }, p)
      expect(r.x >= 0 && r.y >= 0 && r.x + r.side <= p.w && r.y + r.side <= p.h && r.side >= 1 && r.out <= r.side).toBe(true)
    }
  })
  it("zooms about a point: what is under it stays", () => {
    const z = zoomCrop(FIT, 2, wide, 0.25, -0.1)
    expect(z).toEqual({ k: 2, x: -0.25, y: 0.1 })
    // the photo's spot under the point, before and after
    const r = cropRect(z, wide)
    expect(Math.abs(r.x + (0.5 + 0.25) * r.side - (750 + 0.75 * 1500))).toBeLessThan(1)
  })
  it("the slider goes from end to end", () => {
    expect(slideOf(1, 5)).toBe(0)
    expect(slideOf(5, 5)).toBe(1)
    expect(slideTo(slideOf(2.2, 5), 5)).toBeCloseTo(2.2)
    expect(slideOf(1, 1)).toBe(0)
    expect(slideTo(0.5, 1)).toBe(1)
  })
  it("knows when nothing was moved", () => {
    expect(sameCrop(FIT, { k: 1, x: 0.0005, y: 0 })).toBe(true)
    expect(sameCrop(FIT, { k: 1, x: 0.05, y: 0 })).toBe(false)
  })
})
