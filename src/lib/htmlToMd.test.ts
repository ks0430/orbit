import { describe, expect, it } from "vitest"
import { nodesToMd, type DNode } from "./htmlToMd"

type Kid = DNode | string
const text = (s: string): DNode => ({ nodeType: 3, nodeName: "#text", textContent: s, childNodes: [] })
const h = (tag: string, attrs: Record<string, string> | null, ...kids: Kid[]): DNode => {
  const c = kids.map((k) => (typeof k === "string" ? text(k) : k))
  return { nodeType: 1, nodeName: tag.toUpperCase(), childNodes: c, textContent: c.map((k) => k.textContent).join(""), getAttribute: (n) => attrs?.[n] ?? null }
}
const md = (...kids: Kid[]) => nodesToMd(h("body", null, ...kids))

describe("HTML to Markdown", () => {
  it("headings, paragraphs, lists", () => {
    expect(md(h("h2", null, "Packing"), "\n", h("p", null, "Two  ", h("strong", null, "light "), "bags\n only"), h("ul", null, "\n", h("li", null, "Coat"), h("li", null, h("p", null, "Boots"), h("ol", null, h("li", null, "left"), h("li", null, "right"))))))
      .toBe("## Packing\n\nTwo **light** bags only\n\n- Coat\n- Boots\n  1. left\n  2. right")
  })
  it("links: web and mail only", () => {
    expect(md(h("p", null, "see ", h("a", { href: "https://example.com/a" }, "this"), " or ", h("a", { href: "javascript:x()" }, "that"))))
      .toBe("see [this](https://example.com/a) or that")
    expect(md(h("a", { href: "https://example.com/" }, "https://example.com"))).toBe("https://example.com/")
    expect(md(h("a", { href: "javascript:x()" }, "that"))).toBeNull()
  })
  it("no structure (plain text, code editors): null", () => {
    expect(md("hello")).toBeNull()
    expect(md(h("div", { style: "font-family: Menlo" }, h("div", null, h("span", { style: "color:#569cd6;font-weight:bold" }, "const"), h("span", null, " a"))))).toBeNull()
    expect(md(h("pre", null, h("span", null, "x")))).toBeNull()
    expect(md(h("b", { style: "font-weight:normal", id: "docs-internal-guid-1" }, h("span", { style: "font-weight:400" }, "x")))).toBeNull()
  })
  it("Google Docs: the wrapper is not bold, spans can be, lists nest in lists", () => {
    expect(md(h("b", { style: "font-weight:normal", id: "docs-internal-guid-1" },
      h("p", null, h("span", { style: "font-weight:700" }, "Title")),
      h("ul", null, h("li", null, h("p", null, h("span", { style: "font-weight:400" }, "a"))), h("ul", null, h("li", null, h("p", null, "b")))))))
      .toBe("**Title**\n- a\n  - b")
  })
  it("checklists, quotes, code, dividers, tables, line breaks", () => {
    expect(md(h("ul", null, h("li", null, h("input", { type: "checkbox", checked: "" }), " done"), h("li", null, h("input", { type: "checkbox" }), " open")))).toBe("- [x] done\n- [ ] open")
    expect(md(h("blockquote", null, h("p", null, "a"), h("p", null, "b")), h("hr", null), h("pre", null, "x = 1\n  y\n"))).toBe("> a\n>\n> b\n\n---\n\n```\nx = 1\n  y\n```")
    expect(md(h("em", null, "a", h("br", null), "b"), h("table", null, h("tr", null, h("td", null, "1"), h("td", null, "2")), h("tr", null, h("td", null, "3"), h("td", null, "4"))))).toBe("*a*\n*b*\n1 | 2\n3 | 4")
    expect(md(h("div", null, "one"), h("div", null, "two ", h("code", null, "x")), h("ul", null, h("li", null, "c")))).toBe("one\ntwo `x`\n\n- c")
  })
  it("never keeps scripts or styles", () => {
    expect(md(h("style", null, "p{}"), h("script", null, "x()"), h("ul", null, h("li", null, "a", h("script", null, "y()"))))).toBe("- a")
  })
})
