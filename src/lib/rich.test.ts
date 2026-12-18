import { describe, expect, it } from "vitest"
import { isSimple, isUrl, parseInline, parseRich, plain, safeUrl, toggleCheck, type Block, readable } from "./rich"

/** spans as a short string: <b>, <i>, <s>, <c>, <a url>, <t tag> */
const show = (t: string) => parseInline(t).map((s) => {
  let x = s.text
  if (s.code) x = `<c>${x}</c>`
  if (s.tag) x = `<t>${x}</t>`
  if (s.s) x = `<s>${x}</s>`
  if (s.i) x = `<i>${x}</i>`
  if (s.b) x = `<b>${x}</b>`
  if (s.url) x = `<a ${s.url}>${x}</a>`
  return x
}).join("")
const same = (t: string) => expect(show(t)).toBe(t)
const kinds = (t: string) => parseRich(t).map((b) => (b.k === "li" ? `li${b.depth}${b.marker}${b.check === undefined ? "" : b.check ? "[x]" : "[ ]"}` : b.k === "h" ? `h${b.level}` : b.k))
const text = (b: Block) => (b.k === "hr" ? "" : b.k === "code" ? b.text : b.spans.map((s) => s.text).join(""))
const texts = (t: string) => parseRich(t).map(text)

describe("inline", () => {
  it("bold, italic, strike, code", () => {
    expect(show("a **b** c *d* e _f_ g ~~h~~ i `j`")).toBe("a <b>b</b> c <i>d</i> e <i>f</i> g <s>h</s> i <c>j</c>")
    expect(show("***both*** and **bold *it***")).toBe("<b><i>both</i></b> and <b>bold </b><b><i>it</i></b>")
    expect(show("*it **b***")).toBe("<i>it </i><b><i>b</i></b>")
    expect(show("**a** **b**")).toBe("<b>a</b> <b>b</b>")
  })
  it("stays literal when doubtful", () => {
    for (const t of ["2 * 3 * 4", "2*3*4", "2**3**4", "snake_case_name", "__init__", "a - b", "an **unclosed", "an *unclosed", "** spaced **", "~approx~", "*.ts and *.js",
      "f(*args, **kwargs)", "/_tmp/_x", "`open", "[x] y", "[a](b)", "[a](javascript:alert(1))", "****", "* * *", "C# and F#", "5 > 3", "a\\*b"]) same(t)
  })
  it("works next to Chinese and full-width punctuation", () => {
    expect(show("**重点**：后面")).toBe("<b>重点</b>：后面")
    expect(show("前面**重点：**后面")).toBe("前面<b>重点：</b>后面")
    expect(show("（*斜体*），~~旧~~。")).toBe("（<i>斜体</i>），<s>旧</s>。")
    expect(show("看https://example.com/a，然后")).toBe("看<a https://example.com/a>https://example.com/a</a>，然后")
  })
  it("links: only http, https, mailto", () => {
    expect(show("see [the map](https://example.com/a_(b)) now")).toBe("see <a https://example.com/a_(b)>the map</a> now")
    expect(show("[me](mailto:a@example.com)")).toBe("<a mailto:a@example.com>me</a>")
    expect(show("**[b](https://example.com)**")).toBe("<a https://example.com><b>b</b></a>")
    expect(show("[**b** `c`](https://example.com)")).toBe("<a https://example.com><b>b</b></a><a https://example.com> </a><a https://example.com><c>c</c></a>")
    expect(safeUrl("javascript:alert(1)")).toBe(false)
    expect(safeUrl("data:text/html,x")).toBe(false)
    expect(safeUrl("https://")).toBe(false)
    expect(isUrl("https://example.com/x")).toBe(true)
    expect(isUrl("https://example.com and")).toBe(false)
  })
  it("bare URLs end before punctuation and markers, and keep their _ and *", () => {
    expect(show("(https://example.com/a_b_c).")).toBe("(<a https://example.com/a_b_c>https://example.com/a_b_c</a>).")
    expect(show("**https://example.com**")).toBe("<a https://example.com><b>https://example.com</b></a>")
    expect(show("https://example.com/#top")).toBe("<a https://example.com/#top>https://example.com/#top</a>")
    same("xhttp://a")
  })
  it("tags: as before, not numbers, not in code", () => {
    expect(show("**#x** a #y_z b")).toBe("<b>#x</b> a <t>#y_z</t> b")
    expect(show("PR #87 #2026plan")).toBe("PR #87 <t>#2026plan</t>")
    expect(show("`#no` **see #yes**")).toBe("<c>#no</c> <b>see </b><b><t>#yes</t></b>")
  })
  it("survives a private-use character and keeps the text", () => {
    same("odd  char")
    expect(show("[ab](https://example.com)")).toContain("ab")
  })
  it("a marker never joins two lines", () => same("a **b\nc** d"))
})

describe("blocks", () => {
  it("a plain note is one simple paragraph with its newlines", () => {
    for (const t of ["hello", "#tag at the start", "one\ntwo", "#标签 开头", ">1.5 times", "-5 degrees", "2026. A year", "1.5 times", "---", "```\nopen"]) {
      expect(isSimple(parseRich(t)), t).toBe(true)
      expect(texts(t).join("")).toBe(t)
    }
  })
  it("sections of titles and bullets", () => {
    const b = parseRich("Plan for the week\n- first item\n- second item\n\n\nNext\n* a\n• b\n•c")
    expect(b.map((x) => x.k)).toEqual(["p", "li", "li", "p", "li", "li", "li"])
    expect(b.map((x) => x.gap)).toEqual([false, false, false, true, false, false, false])
    expect(texts("- one\n  wrapped\n- two")).toEqual(["one\nwrapped", "two"])
  })
  it("nesting (two levels), numbers and checklists", () => {
    expect(kinds("- a\n  - b\n    - c\n      - d\n- e")).toEqual(["li0•", "li1•", "li2•", "li2•", "li0•"])
    expect(kinds("1. a\n   - b\n2. c\n\n3) d")).toEqual(["li01.", "li1•", "li02.", "li03)"])
    expect(kinds("1. a\n1. b\n1. c")).toEqual(["li01.", "li02.", "li03."])
    expect(kinds("2. a\n5. b\n\ntext\n\n3. c")).toEqual(["li02.", "li05.", "p", "li03."])
    expect(kinds("- [ ] a\n- [x] b\n- [X] c\n- [x](https://example.com)")).toEqual(["li0•[ ]", "li0•[x]", "li0•[x]", "li0•"])
    expect(kinds("\t- a\n\t\t- b")).toEqual(["li0•", "li1•"])
    expect(kinds("- a\n\n  more\n- b")).toEqual(["li0•", "li0", "li0•"])
  })
  it("headings, quotes, code, dividers", () => {
    expect(kinds("# a\n## b\n### c\n#### d\n#e")).toEqual(["h1", "h2", "h3", "p"])
    expect(kinds("> a\n> b\n>\n> c\nd")).toEqual(["quote", "p"])
    expect(texts("> a\n> b")).toEqual(["a\nb"])
    const c = parseRich("x\n```js\nconst a = 1\n\n- not a list **b** #no\n```\ny")
    expect(c.map((b) => b.k)).toEqual(["p", "code", "p"])
    expect(text(c[1])).toBe("const a = 1\n\n- not a list **b** #no")
    expect(kinds("a\n---\nb")).toEqual(["p", "hr", "p"])
  })
  it("handles Windows line ends", () => expect(texts("- a\r\n- b\r\n")).toEqual(["a", "b"]))
  it("is fast on long awkward text", () => {
    const t = Date.now()
    parseRich("*a _b `c [d ~~e **f ".repeat(1500))
    parseRich("- item **x** #y https://example.com\n".repeat(3000))
    expect(Date.now() - t).toBeLessThan(3000)
  })
})

describe("plain", () => {
  it("strips markers", () => {
    expect(plain("## Title\n\n- **a** [b](https://example.com)\n- [x] c\n1. d\n> e\n---\n`f`")).toBe("Title\na b\nc\nd\ne\nf")
    expect(plain("2 * 3 and #tag")).toBe("2 * 3 and #tag")
  })
})

describe("checklist", () => {
  it("toggles only its own line", () => {
    const body = "list\n- [ ] a\n  - [x] b\n- [ ] c #t"
    expect(toggleCheck(body, 1)).toBe("list\n- [x] a\n  - [x] b\n- [ ] c #t")
    expect(toggleCheck(body, 2)).toBe("list\n- [ ] a\n  - [ ] b\n- [ ] c #t")
    expect(toggleCheck(body, 0)).toBe(body)
    expect(toggleCheck(body, 9)).toBe(body)
    const li = parseRich(body).filter((b) => b.k === "li")
    expect(li.map((b) => b.k === "li" && b.line)).toEqual([1, 2, 3])
  })
})

describe("the note as plain words to select from", () => {
  it("drops the marks and keeps the shape", () => {
    expect(readable("## Title\nTwo days, **no rush**.\n\n- one\n  - deep\n- [x] done\n- [ ] open\n1. first\n> said\n\nSee [the guide](https://example.com/g) and https://example.com/x #tag"))
      .toBe("Title\nTwo days, no rush.\n\n• one\n  • deep\n☑ done\n☐ open\n1. first\nsaid\n\nSee the guide (https://example.com/g) and https://example.com/x #tag")
  })
  it("leaves plain words alone", () => {
    expect(readable("just a thought")).toBe("just a thought")
    expect(readable("line one\nline two")).toBe("line one\nline two")
  })
})
