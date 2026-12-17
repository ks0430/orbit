import { describe, expect, it } from "vitest"
import { rgb, toHex, contrast } from "./colour"
import { excerpt, highlight } from "./highlight"
import { dayPhase, phasePath } from "./moon"
import { monthMood, type Note } from "./notes"
import { chipOn, DEFAULT_LOOK, inkOn, parseLook, PRESETS, resolveTheme, sheetTone, statusOn, statusPill, subOn, linkOn, tagOn, THEME_IDS } from "./themes"

describe("themes", () => {
  it("defaults to Eclipse, also for users with nothing or rubbish saved", () => {
    for (const s of [null, undefined, "", "{", "3", '{"theme":"nope"}']) expect(parseLook(s).theme).toBe("eclipse")
    expect(resolveTheme(DEFAULT_LOOK)).toMatchObject({ page: "#F8F8F9", ink: "#101114", dark: false, surface: "flat", stars: false })
  })
  it("keeps a valid look and repairs bad parts", () => {
    const l = { ...DEFAULT_LOOK, theme: "snow" as const, bg: "colour" as const, colour: "#123456", element: false }
    expect(parseLook(JSON.stringify(l))).toEqual(l)
    expect(parseLook('{"theme":"moon","bg":"photo"}')).toMatchObject({ theme: "moon", bg: "theme" }) // the photo is gone
    expect(parseLook('{"theme":"moon","bg":"colour","colour":"red"}').colour).toBe(DEFAULT_LOOK.colour)
    expect(parseLook('{"bg":"photo","photo":{"avg":"#808080","blur":99,"dim":-1}}').photo).toEqual({ avg: "#808080", blur: 30, dim: 0 })
  })
  it("dark themes are dark, only Moon and Black hole have stars, Clear Glass and the Classics are glass", () => {
    const all = THEME_IDS.map((theme) => resolveTheme({ ...DEFAULT_LOOK, theme }))
    expect(all.filter((t) => t.dark).map((t) => t.id)).toEqual(["moon", "blackhole", "soapfilm", "snow"])
    expect(all.filter((t) => t.stars).map((t) => t.id)).toEqual(["moon", "blackhole"])
    expect(all.filter((t) => t.surface === "glass").map((t) => t.id)).toEqual(["glass", "classic", "classic-grey"])
    expect(all.filter((t) => t.classic).map((t) => t.id)).toEqual(["classic", "classic-grey"])
  })
  it("ink, grey text and tags read well on every theme, preset and custom colour", () => {
    const looks = [...THEME_IDS.map((theme) => ({ ...DEFAULT_LOOK, theme })), ...[...PRESETS, "#FF0000", "#00FF00", "#767676", "#3355AA", "#FFE800"].map((colour) => ({ ...DEFAULT_LOOK, bg: "colour" as const, colour }))]
    for (const l of looks) {
      const t = resolveTheme(l)
      for (const s of [t, t.inverse, t.softTone, sheetTone(t)]) {
        expect(contrast(s.ink, s.bg), `${l.theme} ${l.colour} ink on ${s.bg}`).toBeGreaterThanOrEqual(4.3)
        expect(contrast(s.sub, s.bg), `${l.theme} ${l.colour} sub on ${s.bg}`).toBeGreaterThanOrEqual(4.3)
        expect(contrast(tagOn("#B8935A", s), s.bg)).toBeGreaterThanOrEqual(4.3)
        for (const done of [false, true]) expect(contrast(linkOn(s, done), s.bg), `${l.theme} ${l.colour} link on ${s.bg}`).toBeGreaterThanOrEqual(4.3)
        for (const x of ["todo", "doing", "done"] as const) expect(contrast(statusOn(x, s).word, s.bg), `${l.theme} ${l.colour} ${x} on ${s.bg}`).toBeGreaterThanOrEqual(4.3)
        for (const c of [undefined, "#B8935A", "#FFE066", "#1B2A6B"]) for (const solid of [false, true]) {
          const { fill, text } = chipOn(c, s, solid)
          const [r, g, b, a] = fill.startsWith("#") ? [...rgb(fill), 1] : fill.match(/[\d.]+/g)!.map(Number)
          const seen = toHex([r, g, b].map((v, i) => v * a + rgb(s.bg)[i] * (1 - a)))
          expect(contrast(text, seen), `${l.theme} ${l.colour} chip ${c} solid ${solid} on ${s.bg}`).toBeGreaterThanOrEqual(4) // pure red has no better ink
        }
      }
    }
  })
  it("Classic: words, statuses and chips read well on its white and smoky panels, on any page", () => {
    for (const theme of ["classic", "classic-grey"] as const) for (const colour of [null, ...PRESETS, "#FF0000", "#17181C", "#3355AA"]) {
      const t = resolveTheme({ ...DEFAULT_LOOK, theme, ...(colour ? { bg: "colour" as const, colour } : {}) })
      for (const s of [t, t.classic!.panel, t.classic!.smoke]) {
        const on = { ...t, ...s }, at = `${theme} ${colour} on ${s.bg}`
        expect(contrast(s.ink, s.bg), at).toBeGreaterThanOrEqual(4.3)
        expect(contrast(s.sub, s.bg), at).toBeGreaterThanOrEqual(4.3)
        if (s !== t) for (const x of ["todo", "doing", "done"] as const) expect(contrast(statusPill(x, on).word, statusPill(x, on).seen), `${x} pill, ${at}`).toBeGreaterThanOrEqual(4.3)
      }
      expect(t.classic!.panel.dark).toBe(t.dark)
      expect(t.classic!.smoke.dark).toBe(true)
    }
  })
  it("only Classic has the two balls, Classic Grey is one flat light grey", () => {
    const of = (theme: "classic" | "classic-grey", element = true) => resolveTheme({ ...DEFAULT_LOOK, theme, element })
    expect([of("classic").classic!.orbs, of("classic", false).classic!.orbs, of("classic-grey").classic!.orbs]).toEqual([true, false, false])
    expect([of("classic").classic!.flat, of("classic-grey").classic!.flat]).toEqual([false, true])
    expect(of("classic-grey")).toMatchObject({ page: "#EDEEF1", dark: false, element: false })
    expect(of("classic-grey").classic!.panel.bg).toBe("#FFFFFF")
  })
  it("chooses dark or light ink from the page colour", () => {
    expect(inkOn("#FFFFFF")).toBe("#101114")
    expect(inkOn("#17181C")).toBe("#F2F2F5")
    expect(contrast(subOn("#F8F8F9"), "#F8F8F9")).toBeGreaterThanOrEqual(4.5)
  })
  it("a photo: light ones are dimmed to white with dark ink, dark ones to black with light ink", () => {
    const of = (avg: string) => resolveTheme({ ...DEFAULT_LOOK, bg: "photo", photo: { avg, blur: 0, dim: 0.5 } })
    expect(of("#D8D0C0").dark).toBe(false)
    expect(of("#203040").dark).toBe(true)
    expect(of("#203040").stars).toBe(false)
  })
})

describe("moon phases", () => {
  it("new, half and full", () => {
    expect(phasePath(8, 0)).toBe("")
    expect(phasePath(8, 0.5)).toBe("M0,-8 A8,8 0 0 1 0,8 A0.00,8 0 0 1 0,-8Z")
    expect(phasePath(8, 0.25)).toContain("A4.00,8 0 0 0")
    expect(phasePath(8, 0.75)).toContain("A4.00,8 0 0 1")
    expect(phasePath(8, 1)).not.toContain("0 0 1 0,8")
  })
  it("more notes, fuller moon", () => {
    expect(dayPhase(0, 5)).toBe(0)
    expect(dayPhase(9, 9)).toBe(1)
    expect(dayPhase(1, 90)).toBeGreaterThanOrEqual(0.14)
    expect(dayPhase(90, 90)).toBe(1)
    const p = [1, 3, 8, 20, 50, 80].map((n) => dayPhase(n, 80))
    expect([...p].sort((a, b) => a - b)).toEqual(p)
  })
})

describe("search highlight", () => {
  it("marks every match in any case", () => {
    expect(highlight("Week by week", "week")).toEqual([{ text: "Week", hit: true }, { text: " by ", hit: false }, { text: "week", hit: true }])
    expect(highlight("今天不追高", "追高")).toEqual([{ text: "今天不", hit: false }, { text: "追高", hit: true }])
    expect(highlight("abc", " ")).toEqual([{ text: "abc", hit: false }])
    expect(highlight("a.b", ".")).toHaveLength(3)
  })
  it("starts long notes near the match", () => {
    expect(excerpt("a short\nnote", "note")).toBe("a short note")
    const long = `${"word ".repeat(40)}needle end`
    expect(excerpt(long, "needle")).toMatch(/^…(word )+needle end$/)
    expect(excerpt(long, "needle").length).toBeLessThan(60)
  })
})

describe("month summary", () => {
  const n = (day: number, body: string, i = 0): Note => ({ id: `${day}-${i}-${body}`, body, created: new Date(2026, 11, day, 10, i).getTime(), updated: 0 })
  it("names the two main tags and notices a quieter weekend", () => {
    const work = [7, 8, 9, 10].flatMap((d) => [0, 1, 2].map((i) => n(d, "x #work", i)))
    expect(monthMood([...work, n(9, "y #trading"), n(12, "z")])).toEqual({ tags: ["work", "trading"], weekend: "quieter" })
    expect(monthMood([n(7, "a #work")])).toEqual({ tags: ["work"], weekend: null })
    expect(monthMood([])).toEqual({ tags: [], weekend: null })
  })
})
