import { describe, expect, it } from "vitest"
import { addLink, applyEdit, codeBlock, divider, newLine, newLineTyped, pasteBlocks, pasteUrl, SLASH, slashAtCursor, slashEdit, slashExact, slashFilter, slashMarkEdit, slashSpaceTyped, tidyDraft, toggleBlock, toggleList, toggleMark, type Edit, type SlashItem, type SlashKind } from "./compose"
import { STRINGS } from "./i18n"
import { parseRich } from "./rich"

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

describe("title and quote", () => {
  const title = (t: string, a: number, b: number) => toggleBlock(t, a, b, "#")
  const quote = (t: string, a: number, b: number) => toggleBlock(t, a, b, ">")
  it("sets the line's marker", () => {
    expect(on("|", title)).toBe("# |")
    expect(on("ab|c", title)).toBe("# ab|c")
    expect(on("x\nab|\ny", title)).toBe("x\n# ab|\ny")
    expect(on("ab|", quote)).toBe("> ab|")
    expect(on("  ab|", quote)).toBe("> ab|") // a title or quote starts at the edge
  })
  it("replaces a list, title or quote marker", () => {
    expect(on("- |", title)).toBe("# |")
    expect(on("- [ ] a|", title)).toBe("# a|")
    expect(on("2. a|", quote)).toBe("> a|")
    expect(on("## a|", title)).toBe("# a|")
    expect(on("# a|", quote)).toBe("> a|")
    expect(on("> a|", title)).toBe("# a|")
    expect(on("|- a", title)).toBe("# |a")
  })
  it("takes it off again", () => {
    expect(on("# a|", title)).toBe("a|")
    expect(on("> a|", quote)).toBe("a|")
    expect(on("# |", title)).toBe("|")
  })
  it("several lines", () => {
    expect(on("|a\n\nb|", quote)).toBe("|> a\n\n> b|")
    expect(on("|> a\n> b|", quote)).toBe("|a\nb|")
    expect(on("|> a\nb|", quote)).toBe("|> a\n> b|")
  })
  it("leaves what only looks like a marker", () => {
    expect(on("-5|", title)).toBe("# -5|")
    expect(on("*a* b|", quote)).toBe("> *a* b|")
    expect(on("#tag x|", title)).toBe("# #tag x|")
  })
})

describe("code block and divider", () => {
  it("code: the line goes inside the fences", () => {
    expect(on("|", codeBlock)).toBe("```\n|\n```")
    expect(on("ab|", codeBlock)).toBe("```\nab|\n```")
    expect(on("x\na|b\ny", codeBlock)).toBe("x\n```\na|b\n```\ny")
    expect(on("x\n|a\nb|\ny", codeBlock)).toBe("x\n```\n|a\nb|\n```\ny")
    expect(parseRich("x\n```\nab\n```\ny").map((b) => b.k)).toEqual(["p", "code", "p"])
  })
  it("divider: on its own line, the cursor on the next", () => {
    expect(on("|", divider)).toBe("---\n|")
    expect(on("ab|", divider)).toBe("ab\n---\n|")
    expect(on("a|b\nc", divider)).toBe("ab\n---\n|\nc")
    expect(on("a\n|\nc", divider)).toBe("a\n---\n|\nc")
    expect(on("- a|", divider)).toBe("- a\n---\n|")
    expect(parseRich("ab\n---\nc").map((b) => b.k)).toEqual(["p", "hr", "p"])
  })
})

describe("/ commands", () => {
  const sl = (s: string) => { const { t, a } = at(s); return slashAtCursor(t, a) }
  it("opens at the start of a line or after a space", () => {
    expect(sl("/|")).toEqual({ start: 0, query: "" })
    expect(sl("/che|")).toEqual({ start: 0, query: "che" })
    expect(sl("a /b|")).toEqual({ start: 2, query: "b" })
    expect(sl("a\n/|")).toEqual({ start: 2, query: "" })
    expect(sl("a\t/待办|")).toEqual({ start: 2, query: "待办" })
    expect(sl("- /|")).toEqual({ start: 2, query: "" })
    expect(sl("/ch|e")).toEqual({ start: 0, query: "ch" })
    expect(sl("see https://a/b and /li|")).toEqual({ start: 20, query: "li" })
  })
  it("not in a word, a URL, after a space, or away from the /word", () => {
    for (const s of ["and/|", "and/or|", "https:/|", "https://|", "https://a/|", "https://a/b|", "see https://a.com/b/c|", "a/b/|", "/usr/bin|", "/ |", "/che |", "/che x|", "|/che", "/che\n|", "中文/|", "1/2|", "", "|"]) expect(sl(s), s).toBeNull()
    expect(sl(`/${"a".repeat(25)}|`)).toBeNull()
  })
  it("not in code or a link", () => {
    for (const s of ["```\n/|", "```js\na /b|\n```", "`a /|", "`a /b|` c", "x `a` `b /|", "[a /b|](https://x.y)"]) expect(sl(s), s).toBeNull()
    expect(sl("`a` /|")).toEqual({ start: 4, query: "" })
    expect(sl("```\na\n```\n/|")).toEqual({ start: 10, query: "" })
  })

  const names = Object.fromEntries(SLASH.map((s) => [s.kind, [STRINGS.en.slash[s.kind], STRINGS.zh.slash[s.kind]]])) as Record<SlashItem, string[]>
  const find = (q: string) => slashFilter(q, names)
  it("lists every command in order", () => {
    expect(find("")).toEqual(["todo", "doing", "done", "star", "title", "bullet", "number", "check", "quote", "code", "divider", "bold", "italic", "link"])
    expect(SLASH.map((s) => s.kind)).toEqual(find(""))
  })
  it("filters by the English name", () => {
    expect(find("che")).toEqual(["check"])
    expect(find("CHE")).toEqual(["check"])
    expect(find("ti")).toEqual(["title"])
    expect(find("q")).toEqual(["quote"])
    expect(find("c")).toEqual(["check", "code", "done"])
    expect(find("div")).toEqual(["divider"])
    expect(find("num")).toEqual(["number"])
    expect(find("bulletl")).toEqual(["bullet"])
    expect(find("codeblock")).toEqual(["code"])
    expect(find("list")).toEqual(["bullet", "number", "check"])
    expect(find("link")).toEqual(["link"])
  })
  it("filters by the Chinese name", () => {
    expect(find("标题")).toEqual(["title"])
    expect(find("待办")).toEqual(["todo", "check"])
    expect(find("清单")).toEqual(["check"])
    expect(find("列表")).toEqual(["bullet", "number"])
    expect(find("引")).toEqual(["quote"])
    expect(find("代码")).toEqual(["code"])
    expect(find("分")).toEqual(["divider"])
    expect(find("粗")).toEqual(["bold"])
    expect(find("斜体")).toEqual(["italic"])
    expect(find("链接")).toEqual(["link"])
  })
  it("knows the obvious short words, an exact one first", () => {
    expect(find("h1")).toEqual(["title"])
    expect(find("todo")).toEqual(["todo", "check"])
    expect(find("ul")).toEqual(["bullet"])
    expect(find("ol")).toEqual(["number"])
    expect(find("hr")).toEqual(["divider"])
    expect(find("b")[0]).toBe("bold")
    expect(find("b")).toContain("bullet")
    expect(find("i")).toEqual(["italic", "star"])
    expect(find("url")).toEqual(["link"])
    expect(find("---")).toEqual(["divider"])
  })
  it("statuses and Important (EV0-132)", () => {
    expect(find("do")).toEqual(["todo", "doing", "done"])
    expect(find("d")).toEqual(["todo", "doing", "done", "divider"])
    expect(find("done")).toEqual(["done"])
    expect(find("doing")).toEqual(["doing"])
    expect(find("wip")).toEqual(["doing"])
    expect(find("progress")).toEqual(["doing"])
    expect(find("finished")).toEqual(["done"])
    expect(find("complete")).toEqual(["done"])
    expect(find("star")).toEqual(["star"])
    expect(find("imp")).toEqual(["star"])
    expect(find("important")).toEqual(["star"])
    expect(find("进行")).toEqual(["doing"])
    expect(find("完成")).toEqual(["done"])
    expect(find("重要")).toEqual(["star"])
    // the checklist stays easy to reach
    expect(find("check")[0]).toBe("check")
    expect(find("list")).toContain("check")
    expect(find("[]")).toEqual(["check"])
  })
  it("knows a mark's whole word", () => {
    const ex = (q: string) => slashExact(q, names)
    expect(ex("todo")).toBe("todo")
    expect(ex("TODO")).toBe("todo")
    expect(ex("to do")).toBe("todo")
    expect(ex("done")).toBe("done")
    expect(ex("wip")).toBe("doing")
    expect(ex("imp")).toBe("star")
    expect(ex("完成")).toBe("done")
    expect(ex("待办")).toBe("todo")
    expect(ex("重要")).toBe("star")
    for (const q of ["", "do", "don", "check", "h1", "b", "待"]) expect(ex(q), q).toBeNull()
  })
  it("a picked mark takes the /word away", () => {
    const { t, a } = at("Pay the water bill /do|"), sl = slashAtCursor(t, a)!
    expect(out(t, slashMarkEdit(t, sl.start, a))).toBe("Pay the water bill |")
    const m = at("a /done| b")
    expect(out(m.t, slashMarkEdit(m.t, 2, m.a))).toBe("a |b")
    const z = at("/todo| buy milk")
    expect(out(z.t, slashMarkEdit(z.t, 0, z.a))).toBe("|buy milk")
    const y = at("x/a /st|ar")
    expect(out(y.t, slashMarkEdit(y.t, 4, y.a))).toBe("x/a |ar")
  })
  it("a space typed after a mark's whole /word picks it (phones)", () => {
    const sp = (prev: string, next: string) => slashSpaceTyped(prev, next, names)
    const r = sp("Pay the water bill /done", "Pay the water bill /done ")!
    expect(r.mark).toBe("done")
    expect(applyEdit("Pay the water bill /done ", r.edit)).toBe("Pay the water bill ")
    expect(r.edit.start).toBe(19)
    const m = sp("/todo\nmore", "/todo \nmore")!
    expect(m.mark).toBe("todo")
    expect(applyEdit("/todo \nmore", m.edit)).toBe("\nmore")
    expect(sp("a /完成", "a /完成 ")!.mark).toBe("done")
    expect(sp("a /star", "a /star\u00a0")!.mark).toBe("star")
    for (const [p, n] of [["a /do", "a /do "], ["a /done", "a /doneX"], ["a /check", "a /check "], ["a/done", "a/done "], ["```\n/done", "```\n/done "],
      ["`x /done", "`x /done "], ["[a /done](https://x.y)", "[a /done ](https://x.y)"], ["see https://x.y/done", "see https://x.y/done "], ["a /done", "a /done  "]]) {
      expect(sp(p, n), p).toBeNull()
    }
  })
  it("nothing for other words", () => {
    for (const q of ["x", "zzz", "usr", "checklists", "。"]) expect(find(q), q).toEqual([])
  })

  /** "a /che|": the command is picked at the cursor */
  const pick = (s: string, kind: SlashKind) => {
    const { t, a } = at(s), sl = slashAtCursor(t, a)!
    return out(t, slashEdit(t, sl.start, a, kind))
  }
  it("block commands set the line", () => {
    expect(pick("/|", "title")).toBe("# |")
    expect(pick("/ti|", "title")).toBe("# |")
    expect(pick("hello /h1|", "title")).toBe("# hello |")
    expect(pick("/|", "bullet")).toBe("- |")
    expect(pick("a\n/ul|\nb", "bullet")).toBe("a\n- |\nb")
    expect(pick("/|", "number")).toBe("1. |")
    expect(pick("1. a\n/ol|", "number")).toBe("1. a\n2. |")
    expect(pick("/che|", "check")).toBe("- [ ] |")
    expect(pick("- /todo|", "check")).toBe("- [ ] |")
    expect(pick("buy milk /todo|", "check")).toBe("- [ ] buy milk |")
    expect(pick("/|", "quote")).toBe("> |")
    expect(pick("- a /q|", "quote")).toBe("> a |")
    expect(pick("/|", "code")).toBe("```\n|\n```")
    expect(pick("x\n/code|\ny", "code")).toBe("x\n```\n|\n```\ny")
    expect(pick("/|", "divider")).toBe("---\n|")
    expect(pick("a\n/hr|", "divider")).toBe("a\n---\n|")
    expect(pick("a /hr|", "divider")).toBe("a \n---\n|")
  })
  it("bold, italic and link go where the / was", () => {
    expect(pick("/|", "bold")).toBe("**|**")
    expect(pick("a /b| c", "bold")).toBe("a **|** c")
    expect(pick("a /i|", "italic")).toBe("a *|*")
    expect(pick("/link|", "link")).toBe("[|](https://)")
    expect(pick("- a /|", "link")).toBe("- a [|](https://)")
  })
  it("is one edit of the text as it was: only what changes", () => {
    expect(slashEdit("abc /b", 4, 6, "bold")).toEqual({ from: 4, to: 6, insert: "****", start: 6, end: 6 })
    expect(slashEdit("abc /h1", 4, 7, "title")).toEqual({ from: 0, to: 7, insert: "# abc ", start: 6, end: 6 })
    expect(slashEdit("/", 0, 1, "bullet")).toEqual({ from: 0, to: 1, insert: "- ", start: 2, end: 2 })
    const e = slashEdit("x /che yy", 2, 6, "check")
    expect(applyEdit("x /che yy", e)).toBe("- [ ] x  yy")
  })
})
