import { describe, expect, it } from "vitest"
import { rgb, toHex, contrast, luminance } from "./colour"
import { excerpt, highlight } from "./highlight"
import { phasePath } from "./moon"
import { BOX_DARK, BOX_LIGHT, BOX_PRESETS, BUBBLE_PRESETS, BUBBLE_STYLES, calendarOn, chipOn, DEFAULT_LOOK, inkOn, onFill, onSurface, parseLook, PRESETS, resolveTheme, sheetTone, softBox, statusOn, statusPill, subOn, linkOn, tagOn, THEME_IDS, type Look } from "./themes"

/** how a see-through fill looks on a surface */
const over = (fill: string, bg: string) => {
  const [r, g, b, a] = fill.startsWith("#") ? [...rgb(fill), 1] : fill.match(/[\d.]+/g)!.map(Number)
  return toHex([r, g, b].map((v, i) => v * a + rgb(bg)[i] * (1 - a)))
}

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
  it("keeps the box colour of a look, and old or broken looks have none", () => {
    expect(DEFAULT_LOOK.box).toBe("auto")
    for (const old of ['{"theme":"classic"}', '{"theme":"classic","box":"red"}', '{"theme":"classic","box":"#FFF"}', '{"theme":"classic","box":7}', '{"theme":"classic","box":null}', '{"theme":"classic","box":"auto"}'])
      expect(parseLook(old), old).toMatchObject({ theme: "classic", box: "auto" })
    expect(parseLook('{"theme":"classic-grey","box":"#f3efe7"}').box).toBe("#F3EFE7")
    const l: Look = { ...DEFAULT_LOOK, theme: "classic-grey", bg: "colour", colour: "#17181C", box: "#FFFFFF" }
    expect(parseLook(JSON.stringify(l))).toEqual(l)
  })
  it("Classic: with no box colour chosen the boxes follow the page, exactly as before", () => {
    for (const theme of ["classic", "classic-grey"] as const) for (const colour of [null, "#FFFFFF", "#17181C"]) {
      const t = resolveTheme({ ...DEFAULT_LOOK, theme, ...(colour ? { bg: "colour" as const, colour } : {}) }), c = t.classic!
      expect(c).toMatchObject({ own: false, fill: null })
      expect(c.panel.bg).toBe(theme === "classic" ? (t.dark ? "#1C1F24" : "#F5F7F9") : t.dark ? "#24272E" : "#FFFFFF")
      expect(c.smoke.bg).toBe("#1C1F24")
      expect(onSurface(t, c.panel)).toEqual({ ...t, ...c.panel, danger: t.danger }) // the page stays the page there
    }
  })
  it("Classic: a chosen box colour makes the boxes that colour on any page; white and the smoky dark stay Classic's own", () => {
    const pages: Partial<Look>[] = [{}, { bg: "colour", colour: "#17181C" }, { bg: "colour", colour: "#F3EFE7" }, { bg: "photo", photo: { avg: "#203040", blur: 0, dim: 0.45 } }, { bg: "photo", photo: { avg: "#D8D0C0", blur: 0, dim: 0.45 } }]
    for (const theme of ["classic", "classic-grey"] as const) for (const page of pages) {
      const of = (box: string) => resolveTheme({ ...DEFAULT_LOOK, theme, ...page, box })
      const auto = of("auto"), light = resolveTheme({ ...DEFAULT_LOOK, theme }).classic!.panel, dark = resolveTheme({ ...DEFAULT_LOOK, theme, bg: "colour", colour: "#17181C" }).classic!.panel
      expect(of(BOX_LIGHT).classic).toMatchObject({ panel: light, own: true, fill: null }) // "Light" = today's light boxes
      expect(of(BOX_DARK).classic).toMatchObject({ panel: dark, own: true, fill: null }) // "Dark" = today's dark ones
      for (const box of [...BOX_PRESETS, "#DDE6F0", "#3A3F48", "#767676", "#FF0000", "#3355AA", "#FFE800"]) {
        const t = of(box), c = t.classic!
        expect({ ...t, classic: null }, `${theme} ${box}: the page`).toEqual({ ...auto, classic: null }) // nothing on the page changes
        if (box !== BOX_LIGHT && box !== BOX_DARK) expect(c).toMatchObject({ fill: box, panel: { bg: box } })
        expect(c.smoke.dark, `${theme} ${box}: smoke is the boxes' opposite`).toBe(!c.panel.dark)
        expect(contrast(c.smoke.bg, c.panel.bg), `${theme} ${box}: smoke stands out`).toBeGreaterThanOrEqual(3)
        // a round button that is on, a toast: Classic's own white or smoky glass, never the box colour
        expect(["#FFFFFF", "#F5F7F9", "#1C1F24"]).toContain(c.smoke.bg)
      }
    }
    expect(BOX_PRESETS.slice(0, 3).every((b) => !resolveTheme({ ...DEFAULT_LOOK, theme: "classic-grey", box: b }).classic!.panel.dark)).toBe(true)
    expect(BOX_PRESETS.slice(3).every((b) => resolveTheme({ ...DEFAULT_LOOK, theme: "classic-grey", box: b }).classic!.panel.dark)).toBe(true)
  })
  it("Classic: ink, grey words, links, statuses and tag chips read well on every box colour, on light and dark pages", () => {
    const pages: Partial<Look>[] = [{}, { bg: "colour", colour: "#17181C" }, { bg: "colour", colour: "#FFFFFF" }, { bg: "photo", photo: { avg: "#203040", blur: 0, dim: 0.45 } }, { bg: "photo", photo: { avg: "#D8D0C0", blur: 0, dim: 0.45 } }]
    for (const theme of ["classic", "classic-grey"] as const) for (const page of pages) for (const box of ["auto", ...BOX_PRESETS, "#DDE6F0", "#3A3F48", "#767676", "#FF0000", "#3355AA", "#FFE800"]) {
      const t = resolveTheme({ ...DEFAULT_LOOK, theme, ...page, box }), c = t.classic!
      for (const s of [c.panel, c.smoke]) {
        const on = onSurface(t, s), at = `${theme} ${JSON.stringify(page)} box ${box} on ${s.bg}`
        expect(contrast(s.ink, s.bg), `ink, ${at}`).toBeGreaterThanOrEqual(4.3)
        expect(contrast(s.sub, s.bg), `sub, ${at}`).toBeGreaterThanOrEqual(4.3)
        expect(contrast(tagOn("#B8935A", s), s.bg), `tag, ${at}`).toBeGreaterThanOrEqual(4.3)
        for (const done of [false, true]) expect(contrast(linkOn(s, done), s.bg), `link, ${at}`).toBeGreaterThanOrEqual(4.3)
        for (const x of ["todo", "doing", "done"] as const) {
          expect(contrast(statusOn(x, on).word, s.bg), `${x}, ${at}`).toBeGreaterThanOrEqual(4.3)
          expect(contrast(statusPill(x, on).word, statusPill(x, on).seen), `${x} pill, ${at}`).toBeGreaterThanOrEqual(4.3)
        }
        for (const col of [undefined, "#B8935A", "#FFE066", "#1B2A6B"]) for (const solid of [false, true]) {
          const { fill, text } = chipOn(col, s, solid)
          expect(contrast(text, over(fill, s.bg)), `chip ${col} solid ${solid}, ${at}`).toBeGreaterThanOrEqual(4)
        }
        // Classic's own pills (a tag without a colour): white or soft grey with dark words, smoky with pale ones; on a
        // box in the user's colour a tint of its ink instead (ui/TagChip, ui/RichText, ui/RichField)
        if (!onFill(c, s)) expect(s.dark ? contrast("#D6DAE0", over("rgba(255,255,255,0.12)", s.bg)) : Math.min(contrast("#1C1F24", "#FFFFFF"), contrast("#1C1F24", "#F0F1F3")), `pill, ${at}`).toBeGreaterThanOrEqual(4.3)
        // the writing box's placeholder and a ticked line keep Classic's fixed greys only on its own white
        if (!s.dark && !c.fill) expect(contrast("#5D6575", s.bg), `placeholder, ${at}`).toBeGreaterThanOrEqual(4.3)
        // what is ringed or filled with the ink shows on the surface: the send button, a chosen swatch, a switch
        expect(contrast(on.inverse.ink, on.inverse.bg), `inverse, ${at}`).toBeGreaterThanOrEqual(4.3)
        if (c.own) expect([on.page, on.sheet, on.inverse.bg]).toEqual([s.bg, s.bg, s.ink])
        expect(contrast(on.danger, s.bg), `danger, ${at}`).toBeGreaterThanOrEqual(3)
      }
    }
  })
  it("a box colour means nothing outside Classic", () => {
    for (const theme of THEME_IDS.filter((x) => !x.startsWith("classic"))) for (const page of [{}, { bg: "colour" as const, colour: "#17181C" }])
      expect(resolveTheme({ ...DEFAULT_LOOK, theme, ...page, box: "#FFFFFF" }), theme).toEqual(resolveTheme({ ...DEFAULT_LOOK, theme, ...page }))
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

describe("the sheet with a note's options", () => {
  const pages = [{}, { bg: "colour" as const, colour: "#17181C" }, { bg: "colour" as const, colour: "#F4E9E7" }, { bg: "photo" as const, photo: { avg: "#2B3A4A", blur: 0, dim: 0.3 } }]
  const sheets = THEME_IDS.flatMap((theme) => pages.flatMap((page) => (theme.startsWith("classic") ? ["auto", ...BOX_PRESETS, "#767676", "#C2553D", "#3355AA", "#FFE800"] : ["auto"]).map((box) => {
    const t = resolveTheme({ ...DEFAULT_LOOK, theme, ...page, box })
    return { name: `${theme} ${JSON.stringify(page)} ${box}`, on: onSurface(t, sheetTone(t)) }
  })))
  it("a status that is not the chosen one reads well in its soft box, in every look", () => {
    for (const { name, on } of sheets) {
      const { fill, word } = softBox(on)
      expect(contrast(word, fill ? over(fill, on.bg) : on.bg), name).toBeGreaterThanOrEqual(4.5)
      // the quiet grey only with some to spare, the ink otherwise
      if (word !== on.ink) expect(contrast(on.sub, over(fill!, on.bg)), name).toBeGreaterThanOrEqual(5)
    }
  })
  it("a surface with no contrast to spare gets no box", () => {
    expect(softBox({ bg: "#FFFFFF", ink: "#101114", sub: "#6B6E76", dark: false }).fill).not.toBeNull()
    expect(softBox({ bg: "#C2553D", ink: inkOn("#C2553D"), sub: inkOn("#C2553D"), dark: false })).toEqual({ fill: null, word: inkOn("#C2553D") })
  })
  it("Delete's red and the words of the lines read well on it", () => {
    for (const { name, on } of sheets) {
      expect(contrast(on.ink, on.bg), name).toBeGreaterThanOrEqual(4.5)
      expect(contrast(on.danger, on.bg), name).toBeGreaterThanOrEqual(4.5)
    }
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

describe("the calendar's colours", () => {
  const looks: Look[] = [
    ...THEME_IDS.map((theme) => ({ ...DEFAULT_LOOK, theme })),
    ...PRESETS.flatMap((colour) => (["eclipse", "glass", "classic", "classic-grey"] as const).map((theme) => ({ ...DEFAULT_LOOK, theme, bg: "colour" as const, colour }))),
    ...BOX_PRESETS.flatMap((box) => (["classic", "classic-grey"] as const).map((theme) => ({ ...DEFAULT_LOOK, theme, box }))),
  ]
  it("in every look: words read on the page and on today's tint, pale day numbers keep 3:1", () => {
    for (const look of looks) {
      const t = resolveTheme(look), on = t.classic?.panel ?? t, c = calendarOn(on), name = JSON.stringify(look)
      expect(c.seen, name).toBe(over(c.tint, on.bg))
      for (const bg of [on.bg, c.seen]) {
        expect(contrast(on.ink, bg), name).toBeGreaterThanOrEqual(4.5)
        expect(contrast(c.sub, bg), name).toBeGreaterThanOrEqual(4.58) // with a margin: the screen rounds colours
        expect(contrast(c.num, bg), name).toBeGreaterThanOrEqual(4.5)
        expect(contrast(c.faint, bg), name).toBeGreaterThanOrEqual(3)
      }
      // pale is paler than a day's own number, and today's tint is only a breath
      expect(contrast(c.faint, on.bg), name).toBeLessThan(contrast(c.num, on.bg))
      expect(contrast(c.seen, on.bg), name).toBeLessThan(1.3)
    }
  })
})

describe("chat bubbles (EV0-99)", () => {
  const PAGES: Partial<Look>[] = [{}, { bg: "colour", colour: "#23262E" }, { bg: "colour", colour: "#F3EFE7" }, { bg: "colour", colour: "#808890" }, { bg: "photo", photo: { avg: "#30343C", blur: 0, dim: 0.45 } }]
  it("keeps the bubble colour of a look; old or broken looks are auto", () => {
    expect(DEFAULT_LOOK.bubble).toBe("auto")
    for (const old of ['{"theme":"moon"}', '{"bubble":"red"}', '{"bubble":"#FFF"}', '{"bubble":7}', '{"bubble":null}', '{"bubble":"auto"}']) expect(parseLook(old).bubble, old).toBe("auto")
    expect(parseLook('{"bubble":"#dce6ff"}').bubble).toBe("#DCE6FF")
    const l: Look = { ...DEFAULT_LOOK, theme: "classic", box: "#FFFFFF", bubble: "#3A3D45" }
    expect(parseLook(JSON.stringify(l))).toEqual(l)
  })
  it("auto: soft grey on a dark page, dark on a light one, in every theme", () => {
    for (const theme of THEME_IDS) for (const page of PAGES) {
      const t = resolveTheme({ ...DEFAULT_LOOK, theme, ...page }), name = `${theme} ${JSON.stringify(page)}`
      expect(t.bubble.dark, name).toBe(true) // light words on every auto bubble
      if (!t.dark) expect(luminance(t.bubble.bg), name).toBeLessThan(0.05) // dark on a light page
      else expect(luminance(t.bubble.bg), name).toBeGreaterThan(luminance(t.page)) // a step lighter than a dark page
    }
  })
  it("auto in Classic does not follow the boxes' colour", () => {
    for (const box of ["auto", ...BOX_PRESETS]) for (const page of PAGES) {
      const base = resolveTheme({ ...DEFAULT_LOOK, theme: "classic", ...page }), t = resolveTheme({ ...DEFAULT_LOOK, theme: "classic", ...page, box })
      expect(t.bubble, `${box} ${JSON.stringify(page)}`).toEqual(base.bubble)
    }
  })
  it("every bubble colour (presets, odd ones) on every look: everything in it reads well", () => {
    for (const theme of THEME_IDS) for (const page of PAGES) for (const bubble of ["auto", ...BUBBLE_PRESETS, "#FF0000", "#767676", "#FFE800", "#3355AA", "#000000", "#FFFFFF"]) {
      const t = resolveTheme({ ...DEFAULT_LOOK, theme, ...page, bubble }), b = t.bubble, name = `${theme} ${JSON.stringify(page)} ${bubble}`
      if (bubble !== "auto") expect([b.bg, b.own], name).toEqual([bubble, true])
      expect(contrast(b.ink, b.bg), name).toBeGreaterThanOrEqual(4.5)
      expect(contrast(b.sub, b.bg), name).toBeGreaterThanOrEqual(4.5)
      const on = onSurface(t, b)
      expect(on.ink, name).toBe(b.ink)
      for (const s of ["todo", "doing", "done"] as const) {
        const w = statusOn(s, { ...b, classic: t.classic }).word
        expect(contrast(w, b.bg), `${name} ${s} word`).toBeGreaterThanOrEqual(4.5)
        if (!t.classic) continue // the pill is Classic's
        const p = statusPill(s, { ...b, classic: t.classic })
        expect(contrast(p.word, p.seen), `${name} ${s}`).toBeGreaterThanOrEqual(4.3)
      }
      for (const c of [undefined, "#E0962F", "#4A86F7"]) {
        const ch = chipOn(c, b)
        expect(contrast(ch.text, over(ch.fill, b.bg)), `${name} chip ${c}`).toBeGreaterThanOrEqual(4.3)
      }
      expect(contrast(linkOn(b), b.bg), name).toBeGreaterThanOrEqual(4.5)
      if (bubble !== "auto") expect(onFill(t.classic, b), name).toBe(true)
    }
  })
})

describe("bubble style (EV0-105)", () => {
  const PAGES: Partial<Look>[] = [{}, { bg: "colour", colour: "#000000" }, { bg: "colour", colour: "#23262E" }, { bg: "colour", colour: "#F3EFE7" }, { bg: "colour", colour: "#808890" }, { bg: "photo", photo: { avg: "#30343C", blur: 0, dim: 0.45 } }]
  it("is none by default; old or broken looks are none; a style is kept", () => {
    expect(DEFAULT_LOOK.bubbleStyle).toBe("none")
    for (const old of ['{"theme":"moon"}', '{"bubbleStyle":"outline"}', '{"bubbleStyle":3}', '{"bubbleStyle":null}']) expect(parseLook(old).bubbleStyle, old).toBe("none")
    for (const s of BUBBLE_STYLES) expect(parseLook(JSON.stringify({ ...DEFAULT_LOOK, bubbleStyle: s })).bubbleStyle).toBe(s)
  })
  it("none draws the bubble colour alone, even when it is the page's colour", () => {
    const t = resolveTheme({ ...DEFAULT_LOOK, theme: "moon", bg: "colour", colour: "#000000", bubble: "#050505" })
    expect(t.bubble.bg).toBe("#050505")
    expect(t.bubbleFace).toEqual({ style: "none", glass: null, hi: null, glow: null })
  })
  it("lighter is a touch lighter on a dark page and a touch darker on a light one; glow adds a halo; glass is see-through", () => {
    for (const page of PAGES) for (const bubble of ["auto", "#050505", "#F5F6F8"]) {
      const base = resolveTheme({ ...DEFAULT_LOOK, ...page, bubble }), name = `${JSON.stringify(page)} ${bubble}`
      const l = resolveTheme({ ...DEFAULT_LOOK, ...page, bubble, bubbleStyle: "lighter" })
      if (base.dark) expect(luminance(l.bubble.bg), name).toBeGreaterThan(luminance(base.bubble.bg))
      else expect(luminance(l.bubble.bg), name).toBeLessThanOrEqual(luminance(base.bubble.bg)) // a near-black one is as dark as it gets
      const g = resolveTheme({ ...DEFAULT_LOOK, ...page, bubble, bubbleStyle: "glow" })
      expect(g.bubble, name).toEqual(base.bubble)
      expect(g.bubbleFace.glow, name).toMatch(/^0px 0px 0px 1px rgba\(.+,0\.04\), 0px 6px 22px rgba\(.+,0\.1\)$/)
      const s = resolveTheme({ ...DEFAULT_LOOK, ...page, bubble, bubbleStyle: "glass" })
      expect(s.bubbleFace.glass?.every((c) => /^rgba\(.+,0\.8(4)?\)$/.test(c)), name).toBe(true)
      expect(s.bubbleFace.glow, name).toBeNull()
    }
  })
  it("every style, every bubble colour, every look: everything in a bubble reads well", () => {
    for (const bubbleStyle of BUBBLE_STYLES) for (const theme of THEME_IDS) for (const page of PAGES) for (const bubble of ["auto", ...BUBBLE_PRESETS, "#FF0000", "#767676", "#000000", "#050505", "#FFFFFF"]) {
      const t = resolveTheme({ ...DEFAULT_LOOK, theme, ...page, bubble, bubbleStyle }), b = t.bubble, name = `${bubbleStyle} ${theme} ${JSON.stringify(page)} ${bubble}`
      expect(contrast(b.ink, b.bg), name).toBeGreaterThanOrEqual(4.5)
      expect(contrast(b.sub, b.bg), name).toBeGreaterThanOrEqual(4.5)
      if (t.bubbleFace.glass) for (const c of t.bubbleFace.glass) { // both ends of the see-through fill, on the page
        expect(contrast(b.ink, over(c, t.page)), name).toBeGreaterThanOrEqual(4.5)
        expect(contrast(b.sub, over(c, t.page)), name).toBeGreaterThanOrEqual(4.5)
      }
      for (const s of ["todo", "doing", "done"] as const) expect(contrast(statusOn(s, { ...b, classic: t.classic }).word, b.bg), `${name} ${s}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(linkOn(b), b.bg), name).toBeGreaterThanOrEqual(4.5)
    }
  })
})
