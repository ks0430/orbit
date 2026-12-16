import { describe, expect, it } from "vitest"
import { applyEdit, type Edit } from "./compose"
import { addTag, parseTags, stripTrailingTags } from "./notes"
import { pasteRaw, rememberCopy, typed, unmark } from "./rawHash"
import { parseRich, plain, RAW } from "./rich"

const paste = (text: string, at: number, s: string) => {
  const e: Edit = { from: at, to: at, insert: s, start: at + s.length, end: at + s.length }
  return applyEdit(text, pasteRaw(text, e))
}

describe("a pasted # is text, not a tag", () => {
  it("marks only what would be a tag", () => {
    const s = "see #general and PR #87, `#x` https://a.com/ #b\n## Title\n#心态"
    const b = paste("", 0, s)
    expect(parseTags(b)).toEqual([])
    expect(unmark(b)).toBe(s)
    expect(b).toBe(`see #${RAW}general and PR #87, \`#x\` https://a.com/ #${RAW}b\n## Title\n#${RAW}心态`)
    expect(parseRich(b)[1].k).toBe("h")
    expect(plain(b)).not.toContain(RAW)
  })
  it("leaves typed tags around it alone, and tags can still be added", () => {
    const b = paste("mine #work ", 11, "fix #foo")
    expect(parseTags(b)).toEqual(["work"])
    expect(parseTags(addTag(b, "foo"))).toEqual(["work", "foo"])
    expect(stripTrailingTags(`${paste("", 0, "a #foo")} #work`)).toBe(`a #${RAW}foo`)
  })
  it("phones: several characters at once are a paste, typing is not", () => {
    expect(typed("hi ", "hi see #foo")).toEqual({ text: `hi see #${RAW}foo`, cursor: 12 })
    let v = ""
    for (const c of "a #work b") { const n = v + c; v = typed(v, n)?.text ?? n }
    expect(parseTags(v)).toEqual(["work"])
    expect(typed("a #wrk", "a #work")).toBeNull() // autocorrect
    expect(typed("x #B", "x #B点")).toBeNull() // Chinese keyboard
  })
  it("\\#word typed is text; the mark goes when its # or word goes", () => {
    expect(typed("\\#", "\\#f")).toEqual({ text: `#${RAW}f`, cursor: 3 })
    expect(typed("a #foo", "a \\#foo")).toEqual({ text: `a #${RAW}foo`, cursor: 4 })
    expect(typed(`a #${RAW}foo`, `a ${RAW}foo`)).toEqual({ text: "a foo", cursor: 2 })
    expect(typed(`#${RAW}f`, `#${RAW}`)).toEqual({ text: "#", cursor: 1 })
  })
  it("text copied or cut here keeps its tags when pasted back", () => {
    rememberCopy(`x #${RAW}raw #mine`)
    expect(paste("", 0, "x #raw #mine")).toBe(`x #${RAW}raw #mine`)
    typed("go #gym now", "")
    expect(parseTags(typed("", "go #gym now")?.text ?? "go #gym now")).toEqual(["gym"])
    expect(parseTags(typed("", "other #gym")!.text)).toEqual([])
  })
})
