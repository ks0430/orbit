/** note bodies the rich writing box must give back as they are read: the demo notes, every string in rich.test.ts and
 *  a list of awkward ones. Only the tests use this. */
// @ts-ignore the tests run in Node; the app has no Node types
import { readFileSync } from "node:fs"
import { demoNotes } from "./demo"

const RAW = "⁠"

export const TRICKY: string[] = [
  // lists
  "- one\n  - two\n    - three\n  - two again\n- one again",
  "1. first\n   - under it\n     - and deeper\n2. second\n3. third",
  "- [ ] open\n- [x] done\n- [X] done too\n  - [x] nested done\n- [ ] last",
  "# Title\n- a\n- b",
  "## 标题\n\n1. 第一\n2. 第二\n\n- [x] 完成\n- [ ] 未完成",
  "Before we go\n- [x] Check the tyres\n- [ ] Download the offline map",
  "* star\n* bullets\n• dot\n•nospace",
  "1) one\n2) two\n\n3) three",
  "1. a\n1. b\n1. c",
  "2. a\n5. b\n\ntext\n\n3. c",
  "- a\n\n  more words\n- b",
  "- one\n  wrapped\n- two",
  "- a\n\n- b\n\n\n- c",
  "\t- a\n\t\t- b",
  "- a\n    - four spaces\n        - eight",
  "- **bold** item\n- *italic* item #tag\n- [link](https://example.com) item",
  "- ",
  "- a\n- ",
  "1. a\n2. ",
  "- a\n  - ",
  "# ",
  "> ",
  "- [ ] ",
  "- [ ] a\n- [ ] ",
  // titles, quotes, code, dividers
  "# One\n## Two\n### Three\n#### not a title\n#nor this",
  "## Title ##\ntext",
  "> a quote\n> on two lines\n>\n> and a third\nafter",
  "> **bold** in a quote #tag",
  "```\ncode\n```",
  "x\n```js\nconst a = 1\n\n# not a title\n* not *italic* **b**\n- not a list #no\n\n```\ny",
  "```\n\n\n```",
  "```\nopen and never closed\n# title",
  "a\n---\nb",
  "a\n\n-----\n\nb",
  "---",
  "---\n---",
  // inline
  "**bold** *italic* _italic_ ~~strike~~ `code` [text](https://example.com)",
  "***both*** and **bold *it*** and *it **b***",
  "a `` code with ` tick `` b",
  "**bold with `code` inside** and [**bold** link `c`](https://example.com/a_(b))",
  "see https://example.com/a_b_c?x=1#top, then (https://example.com/x).",
  "看https://example.com/a，然后 [链接](https://example.com/中)",
  "mail [me](mailto:a@example.com) or [not a link](javascript:alert(1))",
  "~~旧的~~ **重点**：后面 *斜体*，`代码`",
  "前面**重点：**后面",
  // tags
  "a #tag in the middle and one at the #end",
  "#start and #中文标签 and #with-dash. and #a.b",
  "PR #87 and #2026plan and C# and F#",
  `pasted #${RAW}hash stays text, typed #tag is a tag`,
  `#${RAW}first and **#${RAW}bold**`,
  "**#x** a #y_z b",
  "`#no` **see #yes**",
  // paragraphs and spaces
  "one\n\ntwo\n\n\nthree",
  "one\ntwo\nthree",
  "trailing spaces   \nnext line  ",
  "  leading spaces\n\ttab",
  "   \n\n  ",
  "\n\nstarts with empty lines",
  "ends with empty lines\n\n",
  // characters that look like markers
  "2 * 3 * 4 and 2*3*4 and 2**3**4",
  "snake_case_name and __init__ and /_tmp/_x",
  "an **unclosed and an *unclosed and `open",
  "[x] y and [a](b) and [ ] and []",
  "a\\*b and \\#tag and back\\slash",
  "** spaced ** and ~approx~ and ****",
  "f(*args, **kwargs) and *.ts and *.js",
  "5 > 3 and >1.5 times and -5 degrees and 1.5 times",
  "emoji 🎉 👍🏽 and 👨‍👩‍👧 family **🎉 bold**",
  "tabs\tinside\tthe line",
  "odd  char",
  // everything together
  "# Trip\nTwo slow days, **no rush**.\n\n- Pack light\n  - rain jacket\n  - 充电器和雨伞\n- **午饭**：路上买\n\nBefore we go\n- [x] Check\n- [ ] Download\n\n1. Leave at *8:30*\n2. Coffee\n\n> Less planning.\n\n```\nnpm run test # not a tag\n```\n\n---\nNotes from [the guide](https://example.com/guide) #travel",
]

/** every "…" string in rich.test.ts (inputs and expected outputs alike) */
function fromRichTests(): string[] {
  const src: string = readFileSync(new URL("./rich.test.ts", import.meta.url), "utf8")
  const out: string[] = []
  for (const m of src.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
    try { out.push(JSON.parse(`"${m[1]}"`)) } catch { /* not a plain string */ }
  }
  return out
}

export const DEMO = [...new Set(demoNotes().map((n) => n.body))]
export const RICH_TESTS = [...new Set(fromRichTests())]
export const SAMPLES = [...new Set([...DEMO, ...RICH_TESTS, ...TRICKY])]
