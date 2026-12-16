import { describe, expect, it } from "vitest"
import { contrast, DARK_BG, hexToHsl, hslToHex, LIGHT_BG, normalizeHex, readable, textOn } from "./colour"

describe("colour", () => {
  it("normalises and validates hex", () => {
    expect(normalizeHex("5b7db1")).toBe("#5B7DB1")
    expect(normalizeHex(" #5b7db1 ")).toBe("#5B7DB1")
    expect(normalizeHex("#5b7db")).toBeNull()
    expect(normalizeHex("red")).toBeNull()
    expect(normalizeHex("#12345g")).toBeNull()
  })
  it("hsl round trip", () => {
    expect(hslToHex(0, 100, 50)).toBe("#FF0000")
    expect(hslToHex(120, 100, 25)).toBe("#008000")
    const { h, s, l } = hexToHsl("#5B7DB1")
    expect(hslToHex(h, s, l)).toBe("#5B7DB1")
  })
  it("contrast ratio", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 0)
    expect(contrast("#777777", "#777777")).toBeCloseTo(1, 5)
  })
  it("pushes any custom colour until it reads on light and dark surfaces", () => {
    for (const c of ["#FFFF00", "#FFFFFF", "#000000", "#00FF7F", "#5B7DB1", "#202020", "#F0E68C"]) {
      expect(contrast(readable(c, LIGHT_BG), LIGHT_BG)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(readable(c, DARK_BG), DARK_BG)).toBeGreaterThanOrEqual(4.5)
    }
    expect(readable("#1C1F24", LIGHT_BG)).toBe("#1C1F24") // already fine: unchanged
  })
  it("picks white or ink on a filled chip", () => {
    expect(textOn("#FFFF00")).toBe(DARK_BG)
    expect(textOn("#F0E68C")).toBe(DARK_BG)
    expect(textOn("#1C1F24")).toBe("#FFFFFF")
    expect(textOn("#5B7DB1")).toBe("#FFFFFF")
  })
})
