import { describe, expect, it } from "vitest"
import { contrast, DARK_BG, hexToHsl, hexToHsv, hslToHex, hsvToHex, LIGHT_BG, normalizeHex, readable, textOn } from "./colour"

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
  it("hsv ↔ hex", () => {
    expect(hsvToHex(0, 100, 100)).toBe("#FF0000")
    expect(hsvToHex(120, 100, 50)).toBe("#008000")
    expect(hsvToHex(240, 100, 100)).toBe("#0000FF")
    expect(hsvToHex(360, 100, 100)).toBe("#FF0000")
    expect(hsvToHex(200, 0, 100)).toBe("#FFFFFF")
    expect(hsvToHex(200, 80, 0)).toBe("#000000")
    const x = hexToHsv("#5B7BE8")
    expect(Math.round(x.h)).toBe(226)
    expect(Math.round(x.s)).toBe(61)
    expect(Math.round(x.v)).toBe(91)
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 })
    expect(hexToHsv("#FFFFFF")).toEqual({ h: 0, s: 0, v: 100 })
    for (const c of ["#5B7DB1", "#2F6B5A", "#7A3E9D", "#EDEFF4", "#1C1F24", "#C98A6B"]) {
      const { h, s, v } = hexToHsv(c)
      expect(hsvToHex(h, s, v)).toBe(c)
    }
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
