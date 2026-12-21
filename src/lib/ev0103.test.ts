/// <reference types="node" />
/** EV0-103: the iOS keyboard always light, the status bar readable over Modals. Neither shows on the web, so what can be
 *  checked here is checked: the pure rules, and that every TextInput / Modal in the code uses them */
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { backingHeight, backingRadius, KEYBOARD, KEYBOARD_BACKING } from "./keyboard"
import { barFor, modalBarSteps } from "./statusBar"

const SRC = join(__dirname, "..")
const files = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = join(d, f)
  return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(f) && !/\.test\./.test(f) ? [p] : []
})
const tags = (name: string) => files(SRC).flatMap((p) => {
  const s = readFileSync(p, "utf8")
  return [...s.matchAll(new RegExp(`<${name}\\b(?!Instance)([^>]*?)>`, "gs"))].map((m) => ({ file: p.slice(SRC.length + 1), attrs: m[1] }))
})

describe("keyboard: always light", () => {
  it("is light, never dark", () => {
    expect(KEYBOARD).toEqual({ keyboardAppearance: "light" })
    for (const p of files(SRC)) expect(readFileSync(p, "utf8")).not.toMatch(/keyboardAppearance\s*[=:]\s*["']dark/)
  })
  it("every TextInput passes it", () => {
    const all = tags("TextInput")
    expect(all.length).toBeGreaterThanOrEqual(11)
    for (const t of all) expect(t.attrs, t.file).toContain("{...KEYBOARD}")
  })
  it("the backing under the keyboard: iOS only, as tall as the keyboard while it is up", () => {
    expect(backingHeight("ios", true, 336)).toBe(336)
    expect(backingHeight("ios", false, 336)).toBe(0)
    expect(backingHeight("ios", true, 0)).toBe(0)
    expect(backingHeight("android", true, 336)).toBe(0)
    expect(backingHeight("web", true, 336)).toBe(0)
    expect(backingRadius("ios", "26.1")).toBe(26)
    expect(backingRadius("ios", "18.5")).toBe(0)
    expect(backingRadius("android", 35)).toBe(0)
    expect(KEYBOARD_BACKING).toMatch(/^#F/)
  })
})

describe("status bar over Modals (iOS)", () => {
  it("light clock on dark surfaces, dark on light ones", () => {
    expect(barFor(true)).toBe("light")
    expect(barFor(false)).toBe("dark")
  })
  it("a dark side menu on a dark page: 'default' first, so 'light' after it opens counts as a change; then the page's again", () => {
    expect(modalBarSteps(true, true)).toEqual({ before: "default", shown: "light", after: "light" })
    expect(modalBarSteps(true, false)).toEqual({ before: "default", shown: "light", after: "dark" }) // the black file viewer on a light page
    expect(modalBarSteps(false, true)).toEqual({ before: "default", shown: "dark", after: "light" })
    for (const d of [true, false]) expect(modalBarSteps(d, !d).before).not.toBe(modalBarSteps(d, !d).shown)
  })
  it("every Modal goes through useModalBar", () => {
    const all = tags("Modal")
    expect(all.length).toBeGreaterThanOrEqual(6)
    for (const t of all) {
      expect(t.attrs, t.file).toContain("onShow={bar.onShow}")
      expect(t.attrs, t.file).toMatch(/visible=\{[^}]*!bar\.held\}/)
    }
  })
})
