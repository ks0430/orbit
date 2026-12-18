import { describe, expect, it } from "vitest"
import { isSimple, parseInline, parseRich } from "./rich"
import { blocksKey, docToMd, flow, inlineSource, inlineToMd, isAsWritten, marksIn, mdToDoc, mdToRuns, reread, type Run } from "./richDoc"
import { DEMO, RICH_TESTS, SAMPLES, TRICKY } from "./richDoc.fixtures"

const back = (md: string) => docToMd(mdToDoc(md))
const blocks = blocksKey
/** one paragraph of words without any format */
const plainNote = (md: string) => { const b = parseRich(md); return isSimple(b) && (b[0]?.k !== "p" || b[0].spans.every((s) => !s.b && !s.i && !s.s && !s.code && s.url === undefined)) }

describe("round trip", () => {
  it("has the samples", () => {
    expect(DEMO.length).toBeGreaterThan(40)
    expect(RICH_TESTS.length).toBeGreaterThan(100)
    expect(TRICKY.length).toBeGreaterThan(60)
  })
  it("every sample is read the same after going through the lines", () => {
    for (const md of SAMPLES) expect(blocks(back(md)), JSON.stringify(md)).toBe(blocks(md.replace(/\r/g, "")))
  })
  it("a plain one-paragraph note comes back letter for letter", () => {
    let n = 0
    for (const md of SAMPLES) if (plainNote(md) && !md.includes("\r")) { n++; expect(back(md), JSON.stringify(md)).toBe(md) }
    expect(n).toBeGreaterThan(80)
  })
  it("no sample is too odd for the lines (shown as written)", () => {
    expect(SAMPLES.filter(isAsWritten)).toEqual([])
  })
  it("only the spelling of markers changes, and only in these", () => {
    const changed = SAMPLES.filter((md) => back(md) !== md.replace(/\r/g, "")).map((md) => [md, back(md)])
    expect(changed).toMatchSnapshot()
  })
  it("going through twice changes nothing more", () => {
    for (const md of SAMPLES) expect(back(back(md)), JSON.stringify(md)).toBe(back(md))
  })
  it("never loses or adds a character other than a marker or a space", () => {
    const letters = (s: string) => [...s.replace(/[\s*_~`\-•.)\[\]xX>#]/g, "")].sort().join("")
    for (const md of SAMPLES) expect(letters(back(md)), JSON.stringify(md)).toBe(letters(md))
  })
  it("knows where the blocks start, as parseRich does", () => {
    for (const md of SAMPLES) expect(flow(mdToDoc(md)).filter((f) => f.starts).length, JSON.stringify(md)).toBe(parseRich(md).length)
  })
  it("gives list items the level and number they are read with", () => {
    for (const md of SAMPLES) {
      const doc = mdToDoc(md), fl = flow(doc)
      const items = doc.map((l, i) => (l.k === "li" && (l.kind === "check" || l.runs.some((r) => r.text.trim())) ? `${fl[i].depth}${l.kind === "number" ? `${fl[i].num}${l.mark}` : "•"}${l.kind === "check" ? l.checked : ""}` : null)).filter((x) => x !== null)
      const read = parseRich(md).filter((b) => b.k === "li" && b.marker !== "").map((b) => (b.k === "li" ? `${b.depth}${b.marker}${b.check ?? ""}` : ""))
      expect(items, JSON.stringify(md)).toEqual(read)
    }
  })
})

describe("lines", () => {
  const kinds = (md: string) => mdToDoc(md).map((l) => (l.k === "li" ? `${l.kind}${l.depth}` : l.k === "h" ? `h${l.level}` : l.k))
  it("one line each, an empty line is an empty paragraph", () => {
    expect(kinds("# T\n\n- a\n  - b\n1. c\n- [x] d\n> q\n---\nend")).toEqual(["h1", "p", "bullet0", "bullet1", "number0", "check0", "quote", "hr", "p"])
    expect(kinds("a\n```\nb\n\nc\n```\nd")).toEqual(["p", "code", "p"])
    expect(mdToDoc("```js\nb\n\nc\n```")[0]).toEqual({ k: "code", open: "```js", rows: ["b", "", "c"], close: "```" })
  })
  it("a marker just typed is the empty block it starts", () => {
    expect(kinds("- ")).toEqual(["bullet0"])
    expect(kinds("- a\n  - ")).toEqual(["bullet0", "bullet1"])
    expect(kinds("3. ")).toEqual(["number0"])
    expect(kinds("## ")).toEqual(["h2"])
    expect(kinds("> ")).toEqual(["quote"])
    expect(kinds("-")).toEqual(["p"])
    for (const md of ["- ", "- a\n  - ", "3. ", "## ", "> ", "- a\n- \n- c", "1. a\n2. \n3. c"]) expect(back(md)).toBe(md)
  })
  it("writes what the editor makes", () => {
    expect(docToMd([
      { k: "h", level: 2, runs: [{ text: "Plan" }] },
      { k: "li", kind: "bullet", depth: 0, mark: "-", n: 0, checked: false, runs: [{ text: "a " }, { text: "b", b: true }] },
      { k: "li", kind: "bullet", depth: 2, mark: "-", n: 0, checked: false, runs: [{ text: "too deep" }] },
      { k: "li", kind: "check", depth: 0, mark: "-", n: 0, checked: true, runs: [{ text: "done" }] },
      { k: "li", kind: "number", depth: 0, mark: ".", n: 1, checked: false, runs: [{ text: "one" }] },
      { k: "quote", runs: [{ text: "q" }] },
      { k: "code", open: "```", rows: ["x"], close: "```" },
      { k: "hr", src: "---" },
      { k: "p", runs: [{ text: "see " }, { text: "this", url: "https://example.com" }] },
    ])).toBe("## Plan\n- a **b**\n  - too deep\n- [x] done\n1. one\n> q\n```\nx\n```\n---\nsee [this](https://example.com)")
  })
})

describe("words", () => {
  const md = (runs: Run[]) => inlineToMd(runs)
  it("writes the markers around the words, spaces outside", () => {
    expect(md([{ text: "a " }, { text: "b", b: true }, { text: " c" }])).toBe("a **b** c")
    expect(md([{ text: " b ", b: true }])).toBe(" **b** ")
    expect(md([{ text: "bold ", b: true }, { text: "it", b: true, i: true }])).toBe("**bold *it***")
    expect(md([{ text: "x", b: true, i: true, s: true }])).toBe("**~~*x*~~**")
    expect(md([{ text: "a`b", code: true }])).toBe("``a`b``")
    expect(md([{ text: "`a`", code: true }])).toBe("`` `a` ``")
    expect(md([{ text: "b", b: true, url: "https://e.com" }, { text: " c", url: "https://e.com" }])).toBe("[**b** c](https://e.com)")
    expect(md([{ text: "   ", b: true }])).toBe("   ")
    expect(md([{ text: "2 * 3 [x] \\ _a_" }])).toBe("2 * 3 [x] \\ _a_")
  })
  it("reads a line into runs only when they say the same again", () => {
    expect(mdToRuns("a **b** `c` [d](https://e.com) https://e.com #t")).toEqual([{ text: "a " }, { text: "b", b: true }, { text: " " }, { text: "c", code: true }, { text: " " }, { text: "d", url: "https://e.com" }, { text: " https://e.com #t" }])
    for (const t of SAMPLES.flatMap((s) => s.split("\n"))) expect(parseInline(inlineToMd(mdToRuns(t))), JSON.stringify(t)).toEqual(parseInline(t))
  })
  it("knows where each written character is in the words", () => {
    const { md: out, at } = inlineSource([{ text: "a " }, { text: " b", b: true }, { text: "c", code: true }])
    expect(out).toBe("a  **b**`c`")
    expect(at).toEqual([0, 1, 2, -1, -1, 3, -1, -1, -1, 4, -1])
  })
  it("finds #tags and bare addresses, not in code or links, with rich.ts's own rules", () => {
    const m = (runs: Run[]) => marksIn(runs).map((x) => `${x.kind}:${runs.map((r) => r.text).join("").slice(x.start, x.end)}`)
    expect(m([{ text: "a #tag. and https://e.com/x, #2 #ok" }])).toEqual(["tag:#tag", "url:https://e.com/x", "tag:#ok"])
    expect(m([{ text: "#no", code: true }, { text: " " }, { text: "see #yes", b: true }, { text: "#stuck" }])).toEqual(["tag:#yes"])
    expect(m([{ text: "#all", b: true }])).toEqual([])
    expect(m([{ text: "#x", url: "https://e.com" }, { text: " #⁠raw #y" }])).toEqual(["tag:#y"])
  })
  it("sees markers typed by hand that now close", () => {
    expect(reread([{ text: "a **b**" }])).toEqual([{ text: "a " }, { text: "b", b: true }])
    expect(reread([{ text: "a **b" }])).toBeNull()
    expect(reread([{ text: "a " }, { text: "b", b: true }])).toBeNull()
    expect(reread([{ text: "x [t](https://e.com)" }])).toEqual([{ text: "x " }, { text: "t", url: "https://e.com" }])
    // a format the Markdown cannot say (italic inside a word) is shown as it will be read
    expect(reread([{ text: "a" }, { text: "b", i: true }])).toEqual([{ text: "a*b*" }])
  })
})
