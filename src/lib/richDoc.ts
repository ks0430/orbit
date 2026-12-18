/**
 * The rich writing box (web, behind a switch): a note's Markdown as lines an editor can show and change, and back.
 * One line of the body = one Line (an empty line = an empty paragraph), read by the very rules of lib/rich.ts, so what
 * the box shows is what the note will show. Written back, a paragraph is its text as it is: nothing is ever escaped.
 * A line this cannot write back the same way stays plain text, markers and all (as in the plain box).
 * Pure: unit-tested in richDoc.test.ts. The editor's side of it is ui/richState.ts.
 */
import { CHECK_RE, fences, HEAD_RE, HR_RE, listItem, parseInline, parseRich, QUOTE_RE, tagsIn, urlsIn, width, type Span } from "./rich"

/** a stretch of words in one style; url = a [text](url) link (a bare address is just text) */
export type Run = { text: string; b?: true; i?: true; s?: true; code?: true; url?: string }
export type ItemKind = "bullet" | "number" | "check"
export type Line =
  | { k: "p"; runs: Run[] }
  | { k: "h"; level: 1 | 2 | 3; runs: Run[] }
  | { k: "quote"; runs: Run[] }
  /** mark = "-" "*" "•", or for a number what follows it: "." ")"; n = the number as written */
  | { k: "li"; kind: ItemKind; depth: number; mark: string; n: number; checked: boolean; runs: Run[] }
  /** open / close = the ``` lines as written */
  | { k: "code"; open: string; rows: string[]; close: string }
  | { k: "hr"; src: string }

export const textOf = (runs: readonly Run[]) => runs.map((r) => r.text).join("")

// ---- words → Markdown ----
type Mark = "url" | "b" | "s" | "i"
const MARKS: readonly Mark[] = ["url", "b", "s", "i"]
const SIGN = { b: "**", i: "*", s: "~~" } as const
/** a part of the written line; at = where its first character is in the line's own text, -1 = a marker */
type Piece = { s: string; at: number }
type Placed = { run: Run; at: number }

const has = (r: Run, m: Mark) => (m === "url" ? r.url !== undefined : !!r[m])

function leaf({ run, at }: Placed, out: Piece[]) {
  const { text } = run
  if (!text) return
  if (!run.code || !text.trim()) { out.push({ s: text, at }); return }
  let n = 1
  for (const m of text.matchAll(/`+/g)) n = Math.max(n, m[0].length + 1)
  const pad = n > 1 && (text[0] === "`" || text[text.length - 1] === "`") ? " " : ""
  out.push({ s: "`".repeat(n) + pad, at: -1 }, { s: text, at }, { s: pad + "`".repeat(n), at: -1 })
}

/** the runs with the markers that are not open yet; the one that lasts longest goes outside */
function emit(rs: Placed[], open: ReadonlySet<Mark>, out: Piece[]) {
  for (let i = 0; i < rs.length;) {
    const r = rs[i].run
    let best: Mark | null = null, end = i
    for (const m of MARKS) {
      if (open.has(m) || !has(r, m)) continue
      let j = i + 1
      while (j < rs.length && has(rs[j].run, m) && (m !== "url" || rs[j].run.url === r.url)) j++
      if (j > end) { end = j; best = m }
    }
    if (!best) { leaf(rs[i], out); i++; continue }
    wrap(best, rs.slice(i, end), open, out)
    i = end
  }
}

function wrap(m: Mark, group: Placed[], open: ReadonlySet<Mark>, out: Piece[]) {
  const inside = new Set(open).add(m)
  if (m === "url") {
    out.push({ s: "[", at: -1 })
    emit(group, inside, out)
    out.push({ s: `](${group[0].run.url})`, at: -1 })
    return
  }
  // bold, italic, strike: the spaces at the ends stay outside the markers, or they would not be read as markers
  const g = group.slice(), pre: Piece[] = [], post: Piece[] = []
  while (g.length && !g[0].run.code) {
    const { run, at } = g[0], k = run.text.length - run.text.trimStart().length
    if (!k) break
    pre.push({ s: run.text.slice(0, k), at })
    if (k === run.text.length) g.shift()
    else { g[0] = { run: { ...run, text: run.text.slice(k) }, at: at + k }; break }
  }
  while (g.length && !g[g.length - 1].run.code) {
    const { run, at } = g[g.length - 1], k = run.text.trimEnd().length
    if (k === run.text.length) break
    post.unshift({ s: run.text.slice(k), at: at + k })
    if (!k) g.pop()
    else { g[g.length - 1] = { run: { ...run, text: run.text.slice(0, k) }, at }; break }
  }
  if (!g.length) { out.push(...pre, ...post); return }
  out.push(...pre, { s: SIGN[m], at: -1 })
  emit(g, inside, out)
  out.push({ s: SIGN[m], at: -1 }, ...post)
}

function pieces(runs: readonly Run[]): Piece[] {
  const out: Piece[] = []
  let at = 0
  emit(runs.map((run) => { const p = { run, at }; at += run.text.length; return p }), new Set(), out)
  return out
}

/** the words of one line as Markdown */
export const inlineToMd = (runs: readonly Run[]) => (runs.length === 1 && !runs[0].code && !runs[0].b && !runs[0].i && !runs[0].s && runs[0].url === undefined ? runs[0].text : pieces(runs).map((p) => p.s).join(""))

/** the same, and for each character written where it is in the line's own text (-1 = a marker) */
export function inlineSource(runs: readonly Run[]): { md: string; at: number[] } {
  let md = ""
  const at: number[] = []
  for (const p of pieces(runs)) {
    md += p.s
    for (let i = 0; i < p.s.length; i++) at.push(p.at < 0 ? -1 : p.at + i)
  }
  return { md, at }
}

// ---- Markdown → words ----
const KEYS = ["text", "b", "i", "s", "code", "url", "tag"] as const
const sameSpans = (a: readonly Span[], b: readonly Span[]) => a.length === b.length && a.every((x, i) => KEYS.every((k) => x[k] === b[i][k]))
const sameStyle = (a: Run, b: Run) => a.b === b.b && a.i === b.i && a.s === b.s && a.code === b.code && a.url === b.url

/** spans (lib/rich) as runs: a #tag and a bare address are words like the rest, the editor marks them itself */
function runsOf(spans: readonly Span[], line: string): Run[] {
  const bare = urlsIn(line).map((u) => line.slice(u.start, u.end))
  const runs: Run[] = []
  for (const sp of spans) {
    const r: Run = { text: sp.text }
    if (sp.b) r.b = true
    if (sp.i) r.i = true
    if (sp.s) r.s = true
    if (sp.code) r.code = true
    if (sp.url !== undefined) {
      if (sp.text === sp.url && bare[0] === sp.url) bare.shift()
      else r.url = sp.url
    }
    const last = runs[runs.length - 1]
    if (last && !r.code && !last.code && sameStyle(last, r)) last.text += r.text
    else runs.push(r)
  }
  return runs
}

/** one line's words as runs; a line that would not come back the same from its runs is kept as it is written */
export function mdToRuns(line: string): Run[] {
  if (!line) return []
  if (!/[*_~`\[]|:\/\//.test(line)) return [{ text: line }]
  const spans = parseInline(line)
  const runs = runsOf(spans, line)
  return sameSpans(parseInline(inlineToMd(runs)), spans) ? runs : [{ text: line }]
}

/** would the box show this line in another way than its runs say? (markers typed by hand that now close, or formats
 *  the Markdown cannot say): then the runs it should be */
export function reread(runs: readonly Run[]): Run[] | null {
  const md = inlineToMd(runs)
  const next = md.includes("\n") ? null : mdToRuns(md)
  if (!next) return null
  const a = runs.filter((r) => r.text)
  return a.length === next.length && a.every((r, i) => r.text === next[i].text && sameStyle(r, next[i])) ? null : next
}

/** #tags and bare addresses in a line's words, as places in its own text (never inside code or a link) */
export function marksIn(runs: readonly Run[]): { kind: "tag" | "url"; start: number; end: number }[] {
  const { md, at } = inlineSource(runs)
  if (!md.includes("#") && !md.includes("://")) return []
  const out: { kind: "tag" | "url"; start: number; end: number }[] = []
  const add = (kind: "tag" | "url", a: number, b: number) => {
    const start = at[a], last = at[b - 1]
    if (start >= 0 && last - start === b - a - 1) out.push({ kind, start, end: last + 1 })
  }
  let from = 0
  for (const l of md.split("\n")) {
    for (const t of tagsIn(l)) add("tag", from + t.start, from + t.end)
    for (const u of urlsIn(l)) add("url", from + u.start, from + u.end)
    from += l.length + 1
  }
  return out.sort((x, y) => x.start - y.start)
}

// ---- Markdown → lines ----
const LEAD = /^[ \t　]*/
const EMPTY_ITEM = /^([ \t　]*)(?:([-*•])|(\d{1,3})([.)])) $/
const item = (kind: ItemKind, depth: number, mark: string, n: number, checked: boolean, runs: Run[]): Line => ({ k: "li", kind, depth, mark, n, checked, runs })

/** a marker with a space and nothing after it ("- ", "1. ", "# ", "> ") is the empty block the writer just started */
function started(l: string, depth: number): Line | null {
  const h = l.match(/^(#{1,3}) $/)
  if (h) return { k: "h", level: h[1].length as 1 | 2 | 3, runs: [] }
  if (l === "> ") return { k: "quote", runs: [] }
  const m = l.match(EMPTY_ITEM)
  if (!m || m[1] !== "  ".repeat(depth) || (m[3] && String(parseInt(m[3], 10)) !== m[3])) return null
  return m[2] ? item("bullet", depth, m[2], 0, false, []) : item("number", depth, m[4], parseInt(m[3], 10), false, [])
}

/** the same steps as parse() in lib/rich.ts, one Line for each line */
function read(lines: string[]): Line[] {
  const code = new Map(fences(lines))
  const out: Line[] = []
  let indents: number[] = [], quote = false
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (!l.trim()) { out.push({ k: "p", runs: l ? [{ text: l }] : [] }); quote = false; continue }
    const end = code.get(i)
    if (end !== undefined) {
      out.push({ k: "code", open: l, rows: lines.slice(i + 1, end), close: lines[end] })
      indents = []
      quote = false
      i = end
      continue
    }
    const it = listItem(l)
    if (it) {
      const ind = width(it[1])
      while (indents.length && ind < indents[indents.length - 1] - 1) indents.pop()
      if (!indents.length || ind >= indents[indents.length - 1] + 2) indents.push(ind)
      const num = /\d/.test(it[2]), c = num ? null : it[4].match(CHECK_RE)
      out.push(item(num ? "number" : c ? "check" : "bullet", Math.min(2, indents.length - 1), num ? it[2].slice(-1) : it[2], num ? parseInt(it[2], 10) : 0, !!c && c[1] !== " ", mdToRuns(c ? c[2] ?? "" : it[4])))
      quote = false
      continue
    }
    const ind = width(l.match(LEAD)![0])
    if (indents.length && ind >= 2) { // under a list item: its words (an empty marker: the item just started there)
      const st = [...indents]
      while (st.length && ind < st[st.length - 1] - 1) st.pop()
      if (!st.length || ind >= st[st.length - 1] + 2) st.push(ind)
      out.push(started(l, Math.min(2, st.length - 1)) ?? { k: "p", runs: mdToRuns(l) })
      quote = false
      continue
    }
    indents = []
    const h = l.match(HEAD_RE)
    if (h) { out.push({ k: "h", level: h[1].length as 1 | 2 | 3, runs: mdToRuns(h[2]) }); quote = false; continue }
    const qt = l.match(QUOTE_RE)
    if (qt && (qt[1]?.trim() || quote)) { out.push({ k: "quote", runs: mdToRuns(qt[1] ?? "") }); quote = true; continue }
    quote = false
    if (HR_RE.test(l) && lines.some((x) => x.trim() && !HR_RE.test(x))) { out.push({ k: "hr", src: l }); continue }
    out.push(started(l, 0) ?? { k: "p", runs: mdToRuns(l) })
  }
  return out
}

/** blocks as one string, whatever order their fields were set in */
export const blocksKey = (md: string) => JSON.stringify(parseRich(md), (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v))
const sameBlocks = (a: string, b: string) => a === b || blocksKey(a) === blocksKey(b)
/** every line as plain text, exactly as written */
const asWritten = (lines: string[]): Line[] => lines.map((l) => ({ k: "p", runs: l ? [{ text: l }] : [] }))

/** the note as lines. Whatever the text, docToMd(mdToDoc(md)) is read by parseRich as md is: a note the lines cannot
 *  say that way is given as written (plain text, markers and all) */
export function mdToDoc(md: string): Line[] {
  const lines = md.split("\n").map((l) => l.replace(/\r$/, ""))
  const doc = read(lines)
  return sameBlocks(docToMd(doc), lines.join("\n")) ? doc : asWritten(lines)
}
/** was the note too odd for lines (shown as written)? for the tests */
export const isAsWritten = (md: string) => { const lines = md.split("\n").map((l) => l.replace(/\r$/, "")); return !sameBlocks(docToMd(read(lines)), lines.join("\n")) }

// ---- lines → Markdown ----
/** how lib/rich.ts will read the lines once written: for a list item its level and number; `starts` = the line begins
 *  a block of its own (the second line of a paragraph or a quote does not, nor does an empty line) */
export type Flow = { depth: number; num: number; starts: boolean }

function flowOf(doc: readonly Line[], inl: readonly string[]): Flow[] {
  let ctx = -1 // the level of the list item above, -1 = not in a list
  let last: (number | undefined)[] = [] // the numbers so far, by level
  let cur: "p" | "quote" | "li" | null = null // the block that still takes lines
  const out = (starts: boolean, depth = 0, num = 0): Flow => ({ depth, num, starts })
  const joins = (k: "p" | "quote" | "li") => { const was = cur; cur = k; return was !== k }
  const leave = () => { ctx = -1; last = [] }
  /** a line read as a paragraph's (also a marker with nothing after it) */
  const para = (depth = 0, num = 0) => { leave(); return out(joins("p"), depth, num) }
  const block = () => { leave(); cur = null; return out(true) }
  // a --- is only a divider when the note has other words
  const words = doc.some((l, i) => l.k !== "hr" && (l.k !== "p" || (!!inl[i].trim() && !HR_RE.test(inl[i]))))
  return doc.map((l, i) => {
    const blank = !inl[i].trim()
    switch (l.k) {
      case "li": {
        if (l.kind !== "check" && blank) { // a marker alone is not an item yet
          if (ctx < 0 || l.depth <= 0) return para(0, l.n)
          return out(joins("li"), Math.min(l.depth, ctx + 1, 2), l.n)
        }
        const depth = ctx < 0 ? 0 : Math.max(0, Math.min(l.depth, ctx + 1, 2))
        ctx = depth
        cur = "li"
        last.length = Math.min(last.length, depth + 1)
        let num = l.n
        if (l.kind !== "number") last[depth] = undefined
        else { const prev = last[depth]; if (prev !== undefined && num <= prev) num = prev + 1; last[depth] = num }
        return out(true, depth, num)
      }
      case "p":
        if (blank) { cur = null; return out(false) }
        if (ctx >= 0 && width(inl[i].match(LEAD)![0]) >= 2) return out(joins("li")) // the words of the item above
        return para()
      case "h": return blank ? para() : block()
      case "quote":
        if (blank && cur !== "quote") return para()
        leave()
        return out(joins("quote"))
      case "hr": return words ? block() : para()
      case "code": return block()
    }
  })
}

const inlines = (doc: readonly Line[]) => doc.map((l) => ("runs" in l ? inlineToMd(l.runs) : ""))
export const flow = (doc: readonly Line[]) => flowOf(doc, inlines(doc))

export function docToMd(doc: readonly Line[]): string {
  const inl = inlines(doc), fl = flowOf(doc, inl)
  return doc.map((l, i) => {
    switch (l.k) {
      case "p": return inl[i]
      case "h": return `${"#".repeat(l.level)} ${inl[i]}`
      case "quote": return `> ${inl[i]}`
      case "li": return `${"  ".repeat(fl[i].depth)}${l.kind === "number" ? `${l.n}${l.mark}` : l.mark} ${l.kind === "check" ? `[${l.checked ? "x" : " "}] ` : ""}${inl[i]}`
      case "code": return [l.open, ...l.rows, l.close].join("\n")
      case "hr": return l.src
    }
  }).join("\n")
}
