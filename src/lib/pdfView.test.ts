import { describe, expect, it } from "vitest"
import { clampPdfK, drawScale, fitWidth, isPdf, pageAt, pdfStep, READ_W } from "./pdfView"

describe("pdf viewer sums", () => {
  it("knows a PDF by its type or its name", () => {
    expect(isPdf({ name: "Water bill Q4.pdf", type: "application/pdf" })).toBe(true)
    expect(isPdf({ name: "scan.PDF", type: "application/octet-stream" })).toBe(true)
    expect(isPdf({ name: "notes.txt", type: "text/plain" })).toBe(false)
    expect(isPdf({ name: "photo.jpg", type: "image/jpeg" })).toBe(false)
  })
  it("steps the zoom along its stops, from anywhere", () => {
    expect(pdfStep(1, 1)).toBe(1.25)
    expect(pdfStep(1, -1)).toBe(0.75)
    expect(pdfStep(1.6, 1)).toBe(2)
    expect(pdfStep(1.6, -1)).toBe(1.5)
    expect(pdfStep(4, 1)).toBe(4)
    expect(pdfStep(0.5, -1)).toBe(0.5)
    expect(clampPdfK(9)).toBe(4)
    expect(clampPdfK(0.1)).toBe(0.5)
    expect(clampPdfK(NaN)).toBe(1)
  })
  it("fits a page to the room, never wider than a reading width", () => {
    expect(fitWidth(390, true)).toBe(374)
    expect(fitWidth(1280, false)).toBe(READ_W)
    expect(fitWidth(60, true)).toBe(120)
  })
  it("says the page in sight: the last whose top is above the middle", () => {
    const tops = [16, 1000, 2000, 3000]
    expect(pageAt(tops, 0, 800)).toBe(0)
    expect(pageAt(tops, 700, 800)).toBe(1)
    expect(pageAt(tops, 2700, 800)).toBe(3)
    expect(pageAt([], 0, 800)).toBe(0)
  })
  it("draws sharp, but keeps a huge page under the canvas limit", () => {
    expect(drawScale(800, 1100, 2)).toBe(2)
    expect(drawScale(800, 1100, 0)).toBe(1)
    const big = drawScale(3600, 5000, 3)
    expect(3600 * 5000 * big * big).toBeLessThanOrEqual(16_000_001)
  })
})
