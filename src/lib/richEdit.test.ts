import { createHeadlessEditor } from "@lexical/headless"
import { $getRoot, $getSelection, $isElementNode, $isRangeSelection, type ElementNode } from "lexical"
import { describe, expect, it } from "vitest"
import { RAW } from "./rich"
import { $applyBlock, $backspaceAtStart, $caretInfo, $copy, $formatWords, $indent, $link, $newLine, $paste, $removeAll, $replaceAround, $rereadLine, $selectIn, $selectionMarkdown, $shortcut, $slash, $wantsShortcut } from "./richEdit"
import { $fromMarkdown, $toMarkdown, NODES, registerRules } from "./richState"

/** the rich box without a page: the same state and rules, the keys given as the field gives them */
function box(md = "") {
  const e = createHeadlessEditor({ namespace: "test", nodes: NODES, onError: (err) => { throw err } })
  let loading = false
  registerRules(e, () => loading)
  const run = (f: () => void) => e.update(f, { discrete: true })
  const line = (i: number) => $getRoot().getChildren()[i] as ElementNode
  loading = true
  run(() => { $fromMarkdown(md); $getRoot().selectEnd() })
  loading = false
  const x = {
    e, run,
    md: () => e.getEditorState().read($toMarkdown),
    /** the kinds of the lines, as the field's elements */
    kinds: () => e.getEditorState().read(() => $getRoot().getChildren().map((n) => n.getType()).join(" ")),
    /** letters one by one, each followed by the shortcut check the field makes after a key; "\n" = a new line */
    type(text: string) {
      for (const ch of text) {
        if (ch === "\n") { run(() => { if (!$newLine()) { const s = $getSelection(); if ($isRangeSelection(s)) s.insertParagraph() } }); continue }
        run(() => { const s = $getSelection(); if ($isRangeSelection(s)) s.insertText(ch) })
        if (e.getEditorState().read($wantsShortcut)) run(() => { $shortcut() })
      }
      return x
    },
    /** select from…to in line i (to < from: dragged backwards) */
    select(i: number, from: number, to = from) {
      run(() => {
        const s = $selectIn(line(i), Math.min(from, to), Math.max(from, to))
        if (to < from) { const a = { key: s.anchor.key, offset: s.anchor.offset, type: s.anchor.type }; s.anchor.set(s.focus.key, s.focus.offset, s.focus.type); s.focus.set(a.key, a.offset, a.type) }
      })
      return x
    },
    /** select from line i (place a) to line j (place b) */
    across(i: number, a: number, j: number, b: number) {
      run(() => {
        const s = $selectIn(line(i), a), from = { key: s.anchor.key, offset: s.anchor.offset, type: s.anchor.type }
        $selectIn(line(j), b).anchor.set(from.key, from.offset, from.type)
      })
      return x
    },
    paste(plain: string, html = "", types: string[] = ["text/plain"]) { run(() => $paste({ getData: (t) => (t === "text/plain" ? plain : t === "text/html" ? html : ""), types })); return x },
    caret: () => e.getEditorState().read($caretInfo),
  }
  return x
}

describe("Markdown typed in the box", () => {
  const cases: [string, string, string][] = [
    ["# Title", "# Title", "heading"],
    ["## Two", "## Two", "heading"],
    ["### Three", "### Three", "heading"],
    ["#### four", "#### four", "paragraph"],
    ["- one\ntwo", "- one\n- two", "orbit-item orbit-item"],
    ["* star", "* star", "orbit-item"],
    ["1. first\nsecond", "1. first\n2. second", "orbit-item orbit-item"],
    ["7) seven\neight", "7) seven\n8) eight", "orbit-item orbit-item"],
    ["[] todo\nnext", "- [ ] todo\n- [ ] next", "orbit-item orbit-item"],
    ["- [ ] todo", "- [ ] todo", "orbit-item"],
    ["[x] done", "- [x] done", "orbit-item"],
    ["[] a\n[x] b", "- [ ] a\n- [x] b", "orbit-item orbit-item"],
    ["> quote\nmore", "> quote\n> more", "quote quote"],
    ["```let a = 1\nb()", "```\nlet a = 1\nb()\n```", "orbit-code"],
    ["```a\n\n\nafter", "```\na\n```\nafter", "orbit-code paragraph"],
    ["above\n---below", "above\n---\nbelow", "paragraph orbit-hr paragraph"],
    ["a **bold** b", "a **bold** b", "paragraph"],
    ["a *it* b", "a *it* b", "paragraph"],
    ["a _it_ b", "a *it* b", "paragraph"],
    ["a ~~gone~~ b", "a ~~gone~~ b", "paragraph"],
    ["a `code` b", "a `code` b", "paragraph"],
    ["a [text](https://example.com) b", "a [text](https://example.com) b", "paragraph"],
    ["see https://example.com/x now", "see https://example.com/x now", "paragraph"],
    ["2 * 3 * 4 = 24", "2 * 3 * 4 = 24", "paragraph"],
    ["snake_case_name", "snake_case_name", "paragraph"],
    ["- a\n\nb", "- a\nb", "orbit-item paragraph"],
    ["> a\n\nb", "> a\nb", "quote paragraph"],
    ["# T\nplain", "# T\nplain", "heading paragraph"],
    ["a \\#b c", `a #${RAW}b c`, "paragraph"],
    ["## 标题\n买**牛奶**和 #灵感 x", "## 标题\n买**牛奶**和 #灵感 x", "heading paragraph"],
  ]
  for (const [typed, md, kinds] of cases) {
    it(JSON.stringify(typed), () => {
      const x = box().type(typed)
      expect(x.md()).toBe(md)
      expect(x.kinds()).toBe(kinds)
    })
  }
  it("what is typed after a closing marker is plain again", () => {
    const x = box().type("**b** c *i* d")
    const formats = x.e.getEditorState().read(() => ($getRoot().getFirstChild() as ElementNode).getChildren().map((n) => `${n.getTextContent()}:${(n as any).getFormat?.() ?? ""}`))
    expect(formats).toEqual(["b:1", " c :0", "i:2", " d:0"])
  })
  it("a marker inside code or in the middle of a line is not a block", () => {
    expect(box().type("a # b").kinds()).toBe("paragraph")
    expect(box().type("```# x").md()).toBe("```\n# x\n```")
    expect(box("- a").type(" - b").md()).toBe("- a - b")
  })
})

describe("Enter, Backspace, Tab", () => {
  it("an empty item steps out one level, then ends the list", () => {
    const x = box("- a\n  - b").type("\n")
    expect(x.md()).toBe("- a\n  - b\n  - ")
    x.type("\n")
    expect(x.md()).toBe("- a\n  - b\n- ")
    x.type("\n")
    expect(x.md()).toBe("- a\n  - b\n")
    expect(x.kinds()).toBe("orbit-item orbit-item paragraph")
  })
  it("a ticked item is followed by an open one; numbers go on", () => {
    expect(box("- [x] a").type("\nb").md()).toBe("- [x] a\n- [ ] b")
    expect(box("3. a").type("\nb\nc").md()).toBe("3. a\n4. b\n5. c")
  })
  it("Backspace at the start of a formatted line: a plain line", () => {
    for (const [md, plain] of [["# T", "T"], ["- a", "a"], ["1. a", "a"], ["- [x] a", "a"], ["> a", "a"], ["```\na\n```", "a"]]) {
      const x = box(md).select(0, 0)
      let did = false
      x.run(() => { did = $backspaceAtStart() })
      expect([did, x.md(), x.kinds()], md).toEqual([true, plain, "paragraph"])
    }
    const x = box("plain").select(0, 0)
    let did = true
    x.run(() => { did = $backspaceAtStart() })
    expect(did).toBe(false)
    const y = box("# T").select(0, 1)
    y.run(() => { did = $backspaceAtStart() })
    expect([did, y.md()]).toEqual([false, "# T"])
  })
  it("Tab / Shift+Tab: one level in or out, two levels at most, what hangs under it comes along", () => {
    const x = box("- a\n- b\n- c\n- d")
    const tab = (i: number, out = false) => { x.select(i, 0); let did = false; x.run(() => { did = $indent(out) }); return did }
    expect(tab(0)).toBe(true) // the first item has nothing to go under
    expect(x.md()).toBe("- a\n- b\n- c\n- d")
    tab(1); tab(1)
    expect(x.md()).toBe("- a\n  - b\n- c\n- d")
    tab(2); tab(2); tab(2)
    expect(x.md()).toBe("- a\n  - b\n    - c\n- d")
    tab(3); tab(3); tab(3); tab(3)
    expect(x.md()).toBe("- a\n  - b\n    - c\n    - d")
    tab(1, true)
    expect(x.md()).toBe("- a\n- b\n  - c\n  - d")
    tab(1, true)
    expect(x.md()).toBe("- a\n- b\n  - c\n  - d")
    x.select(0, 0)
    let did = true
    box("plain").run(() => { did = $indent(false) })
    expect(did).toBe(false)
  })
})

describe("the format buttons and the / commands", () => {
  it("a line becomes the kind, and a plain line again when it already is", () => {
    const kinds = { title: "# a", bullet: "- a", number: "1. a", check: "- [ ] a", quote: "> a" } as const
    for (const [k, md] of Object.entries(kinds) as [keyof typeof kinds, string][]) {
      const x = box("a")
      x.run(() => $applyBlock(k))
      expect(x.md(), k).toBe(md)
      x.run(() => $applyBlock(k))
      expect(x.md(), k).toBe("a")
    }
  })
  it("several lines at once; empty lines between stay empty", () => {
    const x = box("a\n\nb").across(0, 0, 2, 1)
    x.run(() => $applyBlock("bullet"))
    expect(x.md()).toBe("- a\n\n- b")
    x.run(() => $applyBlock("number"))
    expect(x.md()).toBe("1. a\n\n2. b")
    x.run(() => $applyBlock("number"))
    expect(x.md()).toBe("a\n\nb")
  })
  it("code and divider", () => {
    const x = box("a\nb").across(0, 0, 1, 1)
    x.run(() => $applyBlock("code"))
    expect(x.md()).toBe("```\na\nb\n```")
    x.run(() => $applyBlock("code"))
    expect(x.md()).toBe("a\nb")
    const y = box("a")
    y.run(() => $applyBlock("divider"))
    y.type("b")
    expect(y.md()).toBe("a\n---\nb")
    const z = box("")
    z.run(() => $applyBlock("divider"))
    z.type("b")
    expect(z.md()).toBe("---\nb")
  })
  it("bold / italic on a selection, dragged either way, and off again", () => {
    for (const [from, to] of [[5, 9], [9, 5]]) {
      const x = box("make bold now").select(0, from, to)
      x.run(() => $formatWords("bold"))
      expect(x.md()).toBe("make **bold** now")
      x.run(() => $formatWords("italic"))
      expect(x.md()).toBe("make ***bold*** now")
      x.run(() => $formatWords("bold"))
      expect(x.md()).toBe("make *bold* now")
    }
  })
  it("bold for what is typed next", () => {
    const x = box("a ")
    x.run(() => $formatWords("bold"))
    x.type("b")
    x.run(() => $formatWords("bold"))
    x.type(" c")
    expect(x.md()).toBe("a **b** c")
  })
  it("the link button: the Markdown of a link, its address selected (dragged either way)", () => {
    for (const [from, to] of [[5, 9], [9, 5]]) {
      const x = box("read docs now").select(0, from, to)
      x.run(() => $link())
      expect(x.md()).toBe("read [docs](https://) now")
      expect(x.e.getEditorState().read(() => $getSelection()!.getTextContent())).toBe("https://")
      x.paste("https://example.com/a")
      expect(x.md()).toBe("read [docs](https://example.com/a) now")
      expect(x.e.getEditorState().read(() => ($getRoot().getFirstChild() as ElementNode).getChildren().map((n) => n.getType()))).toEqual(["text", "link", "text"])
    }
    const y = box("see https://example.com").select(0, 4, 23)
    y.run(() => $link())
    expect(y.md()).toBe("see [](https://example.com)")
    const z = box("a ")
    z.run(() => $link())
    expect(z.md()).toBe("a [](https://)")
  })
  it("a / command takes its /word away first", () => {
    const x = box("").type("words /ti")
    x.run(() => $slash("title", 3))
    expect(x.md()).toBe("# words ")
    const y = box("").type("a /b")
    y.run(() => $slash("bold", 2))
    y.type("x")
    expect(y.md()).toBe("a **x**")
    const z = box("").type("/")
    z.run(() => $slash("check", 1))
    z.type("x")
    expect(z.md()).toBe("- [ ] x")
  })
  it("a picked tag takes the place of the word being typed", () => {
    const x = box("a #or b").select(0, 5)
    expect(x.caret()).toEqual({ before: "a #or", after: " b", collapsed: true, atom: false })
    x.run(() => $replaceAround(3, 1, "#Orbit "))
    expect(x.md()).toBe("a #Orbit b")
    expect(x.caret()!.before).toBe("a #Orbit ")
  })
  it("says when the cursor is in code or a link (no tags or commands start there)", () => {
    expect(box("a `code` b").select(0, 4).caret()!.atom).toBe(true)
    expect(box("```\nx\n```").select(0, 1).caret()!.atom).toBe(true)
    expect(box("[t](https://example.com) b").select(0, 1).caret()!.atom).toBe(true)
    expect(box("a b").select(0, 1).caret()!.atom).toBe(false)
    expect(box("```\nab\ncd\n```").select(0, 4).caret()).toEqual({ before: "c", after: "d", collapsed: true, atom: true })
  })
})

describe("paste and copy", () => {
  it("plain words go into the line", () => {
    expect(box("a  c").select(0, 2).paste("b").md()).toBe("a b c")
    expect(box("a").paste(" **b** and *c*").md()).toBe("a **b** and *c*")
  })
  it("Markdown with blocks goes on lines of its own", () => {
    expect(box("").paste("# T\n- a\n- b").md()).toBe("# T\n- a\n- b")
    expect(box("x").paste("# T\n- a").md()).toBe("x\n# T\n- a")
    expect(box("x\r\ny").md()).toBe("x\ny")
    expect(box("").paste("a\r\n\r\nb").md()).toBe("a\n\nb")
  })
  it("an address over selected words is a link (dragged either way); over an address it is the address", () => {
    for (const [from, to] of [[4, 8], [8, 4]]) expect(box("see docs here").select(0, from, to).paste("https://example.com/a(b)").md()).toBe("see [docs](https://example.com/a%28b%29) here")
    expect(box("see https://old.example").select(0, 4, 23).paste("https://example.com").md()).toBe("see https://example.com")
  })
  it("a pasted # stays text: it never makes a tag", () => {
    const x = box("a ").paste("#b c")
    expect(x.md()).toBe(`a #${RAW}b c`)
    expect(x.e.getEditorState().read(() => ($getRoot().getFirstChild() as ElementNode).getChildren().map((n) => n.getType()))).toEqual(["text"])
    expect(box("").paste("x #one\ny #two").md()).toBe(`x #${RAW}one\ny #${RAW}two`)
  })
  it("in code the text goes in as it is", () => {
    expect(box("```\n\n```").select(0, 0).paste("# a\n- b #c").md()).toBe("```\n# a\n- b #c\n```")
    expect(box("a `x` b").select(0, 3).paste("**y**\nz").md()).toBe("a `x**y** z` b")
  })
  it("copy gives the Markdown, without the invisible marks; a tag copied here and pasted back stays a tag", () => {
    const x = box(`# T\n- a **b**\n- c #${RAW}raw #tag`).across(0, 0, 2, 13)
    expect(x.e.getEditorState().read($selectionMarkdown)).toBe(`# T\n- a **b**\n- c #${RAW}raw #tag`)
    let got = ""
    x.run(() => { $copy((t) => { got = t }, false) })
    expect(got).toBe("# T\n- a **b**\n- c #raw #tag")
    const y = box("say #tag now").select(0, 4, 8)
    y.run(() => { $copy((t) => { got = t }, true) })
    expect([got, y.md()]).toEqual(["#tag", "say  now"])
    y.paste("#tag")
    expect(y.md()).toBe("say #tag now")
  })
  it("a part of a line is copied as its words, with their marks", () => {
    const x = box("- one **two** three").select(0, 2, 9)
    expect(x.e.getEditorState().read($selectionMarkdown)).toBe("e **two** t")
    const y = box("- one\n- two").across(0, 1, 1, 2)
    expect(y.e.getEditorState().read($selectionMarkdown)).toBe("ne\n- tw")
  })
  it("everything selected and taken away: one empty plain line", () => {
    for (const md of ["# T\n- a\n- b", "- only", "> q\n---\nx", "```\ncode\n```"]) {
      const x = box(md)
      let did = false
      x.run(() => { $getRoot().select(0, $getRoot().getChildrenSize()); did = $removeAll() })
      expect([did, x.md(), x.kinds()], md).toEqual([true, "", "paragraph"])
    }
    // what is typed next is plain, not in the format of the words that are gone
    const b = box("**bold**")
    b.run(() => { const s = $getRoot().select(0, $getRoot().getChildrenSize()); s.setFormat(1); $removeAll() })
    expect(b.type("x").md()).toBe("x")
    const y = box("# T\n- ab").across(0, 0, 1, 2)
    let got = ""
    y.run(() => { $copy((t) => { got = t }, true) })
    expect([got, y.md(), y.kinds()]).toEqual(["# T\n- ab", "", "paragraph"])
    const z = box("# T\n- ab").across(0, 1, 1, 2)
    let did = true
    z.run(() => { did = $removeAll() })
    expect([did, z.md()]).toEqual([false, "# T\n- ab"])
  })
  it("nothing selected: nothing copied", () => {
    const x = box("abc")
    let did = true
    x.run(() => { did = $copy(() => {}, false) })
    expect(did).toBe(false)
  })
})

describe("a line the cursor has left", () => {
  /** `md` written by hand in the first line, nothing converted on the way (an IME gives its words in one go), then on to the next line */
  const leave = (md: string) => {
    const x = box("")
    x.run(() => { const s = $getSelection(); if ($isRangeSelection(s)) { s.insertRawText(md); s.insertParagraph(); s.insertText("next") } })
    const before = x.md()
    let did = false
    x.run(() => { did = $rereadLine($getRoot().getFirstChild() as ElementNode) })
    return { did, same: x.md() === before && before === `${md}\nnext`, kinds: x.kinds().replace(/ paragraph$/, "") }
  }
  it("shows as the note will, and gives the same Markdown back", () => {
    for (const [md, kinds] of [["# 标题", "heading"], ["## two", "heading"], ["- item", "orbit-item"], ["3. item", "orbit-item"], ["- [x] done", "orbit-item"], ["> said", "quote"], ["---", "orbit-hr"], ["a **b** [c](https://example.com) d", "paragraph"]]) {
      expect(leave(md), md).toEqual({ did: true, same: true, kinds })
    }
  })
  it("leaves a plain line alone", () => {
    for (const md of ["plain words", "#tag first", "2 * 3", "#### four", "-no space", "a - b"]) expect(leave(md), md).toEqual({ did: false, same: true, kinds: "paragraph" })
  })
  it("does not change the kind of the line the cursor is in", () => {
    const x = box("")
    x.run(() => { const s = $getSelection(); if ($isRangeSelection(s)) s.insertRawText("# t") })
    x.run(() => { $rereadLine($getRoot().getFirstChild() as ElementNode) })
    expect([x.md(), x.kinds()]).toEqual(["# t", "paragraph"])
  })
})

describe("the lines stay in step", () => {
  it("every line is a block of its own", () => {
    const x = box("a\nb").type("\nc")
    expect(x.e.getEditorState().read(() => $getRoot().getChildren().every($isElementNode))).toBe(true)
    expect(x.md()).toBe("a\nb\nc")
  })
})
