import { describe, expect, it } from "vitest"
import { addLink, applyEdit, newLine, newLineTyped, pasteBlocks, pasteUrl, tidyDraft, toggleList, toggleMark, type Edit } from "./compose"

/** "a |b| c": the selection is between the bars (one bar = the cursor) */
function at(s: string) {
  const a = s.indexOf("|"), t = s.replace("|", ""), b = t.indexOf("|")
  return b < 0 ? { t, a, b: a } : { t: t.replace("|", ""), a, b }
}
function out(t: string, e: Edit | null) {
  if (!e) return null
  const r = applyEdit(t, e)
  return e.start === e.end ? `${r.slice(0, e.start)}|${r.slice(e.start)}` : `${r.slice(0, e.start)}|${r.slice(e.start, e.end)}|${r.slice(e.end)}`
}
const on = (s: string, f: (t: string, a: number, b: number) => Edit | null) => { const x = at(s); return out(x.t, f(x.t, x.a, x.b)) }

describe("new line in a list", () => {
  it("continues it", () => {
    expect(on("- a|", newLine)).toBe("- a\n- |")
    expect(on("x\n  * a|b", newLine)).toBe("x\n  * a\n  * |b")
    expect(on("9. a|\nz", newLine)).toBe("9. a\n10. |\nz")
    expect(on("2) 中文|", newLine)).toBe("2) 中文\n3) |")
    expect(on("- [x] a|", newLine)).toBe("- [x] a\n- [ ] |")
    expect(on("- a|bc|", newLine)).toBe("- a\n- |")
  })
  it("ends it on an empty item", () => {
    expect(on("- a\n- |", newLine)).toBe("- a\n|")
    expect(on("- [ ] |", newLine)).toBe("|")
    expect(on("1. a\n2. |\nb", newLine)).toBe("1. a\n|\nb")
  })
  it("is a normal new line elsewhere", () => {
    for (const s of ["a|", "a - b|", "|- a", "-| a", "```\n- a|", "-5|", "\n|"]) expect(on(s, newLine), s).toBeNull()
  })
  it("phones: from the text change", () => {
    const typed = (s: string, sel?: number) => { const { t, a } = at(s); return out(t, newLineTyped(t, `${t.slice(0, a)}\n${t.slice(a)}`, { start: sel ?? a, end: sel ?? a })) }
    expect(typed("- a|")).toBe("- a\n- |")
    expect(typed("- a|\n- b")).toBe("- a\n- |\n- b")
    expect(typed("- abc|", 4)).toBe("- abc\n- |") // lagging selection event
    expect(newLineTyped("- a", "- ab", { start: 3, end: 3 })).toBeNull()
    expect(newLineTyped("- a", "- a\nb\nc", { start: 3, end: 3 })).toBeNull()
    expect(newLineTyped("- a\n", "- a", { start: 4, end: 4 })).toBeNull()
  })
  it("the empty last item is not saved", () => {
    expect(tidyDraft("- a\n- ")).toBe("- a")
    expect(tidyDraft("1. a\n2. ")).toBe("1. a")
    expect(tidyDraft("- [ ] a\n- [ ] ")).toBe("- [ ] a")
    expect(tidyDraft(" hello ")).toBe("hello")
    expect(tidyDraft("a\n-")).toBe("a\n-")
    expect(tidyDraft("-")).toBe("-")
  })
})

describe("bold and italic", () => {
  const b = (s: string) => on(s, (t, x, y) => toggleMark(t, x, y, "**"))
  const i = (s: string) => on(s, (t, x, y) => toggleMark(t, x, y, "*"))
  it("wraps and unwraps", () => {
    expect(b("a |bc| d")).toBe("a **|bc|** d")
    expect(b("a **|bc|** d")).toBe("a |bc| d")
    expect(b("a |**bc**| d")).toBe("a |bc| d")
    expect(b("a| bc |d")).toBe("a **|bc|** d")
    expect(i("|重点|")).toBe("*|重点|*")
    expect(i("**|x|**")).toBe("***|x|***")
    expect(i("***|x|***")).toBe("**|x|**")
    expect(b("*|x|*")).toBe("***|x|***")
  })
  it("with nothing selected: a pair to type in, then out again", () => {
    expect(b("a |")).toBe("a **|**")
    expect(b("a **|**")).toBe("a |")
    expect(b("a **b|**")).toBe("a **b**|")
  })
  it("several lines: each on its own, after its marker", () => {
    expect(b("|- a\n\n- [ ] b|")).toBe("- |**a**\n\n- [ ] **b**|")
    expect(b("|- **a**\n- **b**|")).toBe("- |a\n- b|")
  })
})

describe("links", () => {
  it("wraps the selection, with the address selected", () => {
    expect(on("a |b| c", addLink)).toBe("a [b](|https://|) c")
    expect(on("|", addLink)).toBe("[|](https://)")
    expect(on("|https://example.com|", addLink)).toBe("[|](https://example.com)")
  })
  it("a URL pasted over words", () => {
    const p = (s: string, u: string) => on(s, (t, a, b) => pasteUrl(t, a, b, u))
    expect(p("see |the map|", " https://example.com/x ")).toBe("see [the map](https://example.com/x)|")
    expect(p("[b](|https://|)", "https://example.com")).toBeNull()
    expect(p("see |the map|", "some text")).toBeNull()
    expect(p("see |", "https://example.com")).toBeNull()
  })
})

describe("lists", () => {
  const l = (s: string, k: "bullet" | "number" | "check") => on(s, (t, a, b) => toggleList(t, a, b, k))
  it("makes, changes and removes them", () => {
    expect(l("|", "bullet")).toBe("- |")
    expect(l("ab|c", "bullet")).toBe("- ab|c")
    expect(l("- ab|c", "bullet")).toBe("ab|c")
    expect(l("- ab|c", "check")).toBe("- [ ] ab|c")
    expect(l("|a\n\nb|", "number")).toBe("|1. a\n\n2. b|")
    expect(l("|1. a\n2. b|", "number")).toBe("|a\nb|")
    expect(l("1. a\nb|", "number")).toBe("1. a\n2. b|")
    expect(l("  - a|", "number")).toBe("  1. a|")
  })
})

describe("pasted blocks", () => {
  it("start on their own line", () => {
    const p = (s: string, md: string) => on(s, (t, a, b) => pasteBlocks(t, a, b, md))
    expect(p("a|", "- x\n- y")).toBe("a\n- x\n- y|")
    expect(p("|z", "- x\n- y")).toBe("- x\n- y\n|z")
    expect(p("a |b", "**x**")).toBe("a **x**|b")
  })
})
