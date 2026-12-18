import { createHeadlessEditor } from "@lexical/headless"
import { $isLinkNode } from "@lexical/link"
import { $getRoot, $isElementNode, $isTextNode, type LexicalNode } from "lexical"
import { describe, expect, it } from "vitest"
import { isSimple, parseRich, type Span } from "./rich"
import { blocksKey, flow } from "./richDoc"
import { DEMO, RICH_TESTS, SAMPLES, TRICKY } from "./richDoc.fixtures"
import { $fromMarkdown, $getDoc, $isCodeBlockNode, $isDividerNode, $toMarkdown, NODES, registerRules, TagNode, UrlNode } from "./richState"

/** an editor as the rich box makes it (no page: Lexical's headless mode) */
function editor() {
  const e = createHeadlessEditor({ namespace: "test", nodes: NODES, onError: (err) => { throw err } })
  let loading = false
  registerRules(e, () => loading)
  return {
    e,
    load(md: string) { loading = true; try { e.update(() => $fromMarkdown(md), { discrete: true }) } finally { loading = false } },
    md: () => e.getEditorState().read($toMarkdown),
  }
}
/** Markdown → editor state → Markdown */
const through = (md: string) => { const x = editor(); x.load(md); return x.md() }
const plainNote = (md: string) => { const b = parseRich(md); return isSimple(b) && (b[0]?.k !== "p" || b[0].spans.every((s) => !s.b && !s.i && !s.s && !s.code && s.url === undefined)) }

describe("Markdown → editor state → Markdown", () => {
  it("is read the same for every sample (demo notes, rich.test.ts, awkward ones)", () => {
    for (const md of SAMPLES) expect(blocksKey(through(md)), JSON.stringify(md)).toBe(blocksKey(md.replace(/\r/g, "")))
  })
  it("gives a plain one-paragraph note back letter for letter", () => {
    let n = 0
    for (const md of SAMPLES) if (plainNote(md) && !md.includes("\r")) { n++; expect(through(md), JSON.stringify(md)).toBe(md) }
    expect(n).toBeGreaterThan(80)
  })
  it("the demo notes and the awkward ones: how many come back letter for letter", () => {
    const differ = (list: string[]) => list.filter((md) => through(md) !== md.replace(/\r/g, ""))
    expect(differ(DEMO)).toEqual([])
    // these only change how a marker is spelled (_x_ → *x*, * → -… see the snapshot in richDoc.test.ts)
    expect(differ(TRICKY).length).toBe(8)
    // every one that differs is in that snapshot (the demo notes and rich.test.ts may grow: no totals here)
    expect(differ(SAMPLES).every((md) => !DEMO.includes(md))).toBe(true)
    expect(differ(RICH_TESTS).length).toBeLessThan(RICH_TESTS.length / 10)
  })
  it("going through twice changes nothing more", () => {
    for (const md of SAMPLES) expect(through(through(md)), JSON.stringify(md)).toBe(through(md))
  })
})

// what the box shows for each block, letter by letter with its style, against what parseRich says the note shows
const key = (s: Partial<Span>) => `${s.b ? "b" : ""}${s.i ? "i" : ""}${s.s ? "s" : ""}${s.code ? "c" : ""}${s.url ? `<${s.url}>` : ""}${s.tag ? `#${s.tag}` : ""}`
const letters = (spans: { text: string; key: string }[]) => spans.flatMap((s) => [...s.text].filter((c) => /\S/.test(c)).map((c) => `${c}|${s.key}`))
function shown(n: LexicalNode, url?: string): { text: string; key: string }[] {
  if ($isTextNode(n)) {
    const text = n.getTextContent()
    const tag = n instanceof TagNode ? text.slice(1) : undefined
    return [{ text, key: key({ b: n.hasFormat("bold") || undefined, i: n.hasFormat("italic") || undefined, s: n.hasFormat("strikethrough") || undefined, code: n.hasFormat("code") || undefined, url: n instanceof UrlNode ? text : url, tag }) }]
  }
  if ($isLinkNode(n)) return n.getChildren().flatMap((c) => shown(c, n.getURL()))
  if ($isElementNode(n)) return n.getChildren().flatMap((c) => shown(c, url))
  return []
}

describe("what the box shows", () => {
  it("is what the note will show: the same blocks, formats, links, #tags and addresses", () => {
    let blocks = 0
    for (const md of SAMPLES) {
      if (/ #+\s*$/m.test(md) && /^#{1,3} /m.test(md)) continue // "## Title ##": the closing marks stay in sight in the box
      if (/^[ \t]*(?:[-*•]|\d{1,3}[.)]|#{1,3}|>) $/m.test(md)) continue // a marker just typed: the box shows the empty block it starts
      const x = editor()
      x.load(md)
      const want = parseRich(md)
      const got = x.e.getEditorState().read(() => {
        const nodes = $getRoot().getChildren(), fl = flow($getDoc())
        expect(fl.length, JSON.stringify(md)).toBe(nodes.length)
        const out: string[][] = []
        nodes.forEach((n, i) => {
          const mine = $isCodeBlockNode(n) ? letters([{ text: n.getTextContent(), key: "code" }]) : $isDividerNode(n) ? ["hr"] : letters(shown(n))
          if (fl[i].starts) out.push(mine)
          else if (out.length) out[out.length - 1].push(...mine)
        })
        return out
      })
      const read = want.map((b) => (b.k === "code" ? letters([{ text: b.text, key: "code" }]) : b.k === "hr" ? ["hr"] : letters(b.spans.map((s) => ({ text: s.text, key: key(s) })))))
      expect(got, JSON.stringify(md)).toEqual(read)
      blocks += want.length
    }
    expect(blocks).toBeGreaterThan(300)
  })
  it("numbers a list on from its first item once it is changed, not when a note is opened", () => {
    const x = editor()
    x.load("2. a\n5. b\n9. c")
    expect(x.md()).toBe("2. a\n5. b\n9. c")
    x.e.update(() => { $getRoot().getChildren()[1].remove() }, { discrete: true })
    expect(x.md()).toBe("2. a\n3. c")
  })
  it("is never without a line", () => {
    const x = editor()
    x.load("a")
    x.e.update(() => { $getRoot().clear() }, { discrete: true })
    expect(x.e.getEditorState().read(() => $getRoot().getChildrenSize())).toBe(1)
    expect(x.md()).toBe("")
  })
})
