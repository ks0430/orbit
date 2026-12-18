/**
 * Rich text in notes: a small, conservative Markdown subset read from the plain `body` string (nothing else is stored).
 * Blocks: paragraph (newlines kept), - * • bullets, 1. 1) numbers, - [ ] checklists, # ## ### headings, > quote,
 * ``` code, --- divider. Inline: **bold**, *italic* _italic_, ~~strike~~, `code`, [text](url), bare URLs, #tags.
 * Anything unclosed or doubtful stays as written. Pure: unit-tested in rich.test.ts. No RegExp lookbehind (older Safari).
 */

export type Span = { text: string; b?: true; i?: true; s?: true; code?: true; url?: string; tag?: string }
type Base = { /** a blank line came before it */ gap: boolean }
export type Block = Base & (
  | { k: "p" | "quote"; spans: Span[] }
  | { k: "h"; level: 1 | 2 | 3; spans: Span[] }
  /** marker "" = a later paragraph of the item above; line = its line in the body (to toggle a checklist item) */
  | { k: "li"; depth: number; marker: string; check?: boolean; line: number; spans: Span[] }
  | { k: "code"; text: string }
  | { k: "hr" }
)

/** remembers the last `max` results by string */
function memo<T>(fn: (s: string) => T, max = 3000): (s: string) => T {
  const m = new Map<string, T>()
  return (s) => {
    const hit = m.get(s)
    if (hit !== undefined) return hit
    const v = fn(s)
    if (m.size >= max) m.delete(m.keys().next().value!)
    m.set(s, v)
    return v
  }
}

// ---- atoms: the parts of a line nothing else looks into (code, links, URLs) ----
type Atom = { start: number; end: number; span: Span; /** link text, parsed for bold etc. */ label?: string }

/** stands for one atom in a line while the emphasis is read */
const HOLE = ""
const CJK = "　-〿぀-ヿ㐀-䶿一-鿿가-힯＀-￯"
const URL_RE = new RegExp(`https?:\\/\\/[^\\s<>"\`‘-”…${CJK}]+`, "iy")
const LINK_RE = /\[([^\[\]\n]+)\]\(([^\s()]*(?:\([^\s()]*\)[^\s()]*)*)\)/y
const CJK_RE = new RegExp(`[${CJK}]`)
const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c) && !CJK_RE.test(c)
const isSpace = (c: string | undefined) => !c || /\s/.test(c)

/** only web and mail links can be opened */
export const safeUrl = (u: string) => /^(https?:\/\/[^\s/]|mailto:[^\s@]+@[^\s@])/i.test(u)
/** the whole string is one web address */
export const isUrl = (s: string) => /^https?:\/\/[^\s/]\S*$/i.test(s)

function trimUrl(u: string): string {
  const stars = u.indexOf("**")
  if (stars > 0) u = u.slice(0, stars)
  for (;;) {
    const c = u[u.length - 1]
    if (/[.,;:!?'*~]/.test(c)) u = u.slice(0, -1)
    else if ((c === ")" && u.split(")").length > u.split("(").length) || (c === "]" && u.split("]").length > u.split("[").length)) u = u.slice(0, -1)
    else return u
  }
}

function atoms(line: string): Atom[] {
  const out: Atom[] = []
  let i = 0
  while (i < line.length) {
    const c = line[i]
    if (c === "`") {
      let n = 1
      while (line[i + n] === "`") n++
      let j = i + n, end = -1
      while (j < line.length) {
        if (line[j] !== "`") { j++; continue }
        let m = 1
        while (line[j + m] === "`") m++
        if (m === n) { end = j; break }
        j += m
      }
      const inner = end > 0 ? line.slice(i + n, end) : ""
      if (inner.trim()) {
        out.push({ start: i, end: end + n, span: { text: n > 1 ? inner.trim() : inner, code: true } })
        i = end + n
      } else i += n
      continue
    }
    if (c === "[") {
      LINK_RE.lastIndex = i
      const m = LINK_RE.exec(line)
      if (m && safeUrl(m[2])) {
        out.push({ start: i, end: i + m[0].length, span: { text: m[1], url: m[2] }, label: m[1] })
        i += m[0].length
        continue
      }
    }
    if ((c === "h" || c === "H") && !isWord(line[i - 1])) {
      URL_RE.lastIndex = i
      const m = URL_RE.exec(line)
      const u = m ? trimUrl(m[0]) : ""
      if (u && safeUrl(u)) {
        out.push({ start: i, end: i + u.length, span: { text: u, url: u } })
        i += u.length
        continue
      }
    }
    if (c === HOLE) out.push({ start: i, end: i + 1, span: { text: c } })
    i++
  }
  return out
}

// ---- fenced code ----
const FENCE_OPEN = /^\s*```[^`]*$/
const FENCE_CLOSE = /^\s*```\s*$/

/** closed ``` blocks as [first line, last line]; an unclosed one is plain text */
export function fences(lines: string[]): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < lines.length; i++) {
    if (!FENCE_OPEN.test(lines[i])) continue
    let j = i + 1
    while (j < lines.length && !FENCE_CLOSE.test(lines[j])) j++
    if (j >= lines.length) break
    out.push([i, j])
    i = j
  }
  return out
}

/** is the position inside a ``` block (also one still being typed)? */
export function inFence(text: string, pos: number): boolean {
  return (pos > 0 ? text.slice(0, text.lastIndexOf("\n", pos - 1) + 1) : "").split("\n").filter((l) => FENCE_OPEN.test(l)).length % 2 === 1
}

// ---- tags ----
/** an invisible mark after a # that is only text (pasted, see rawHash.ts): "#\u2060word" is not a tag */
export const RAW = "\u2060"
/** #tag: letters (any script), digits, _ - and . inside; ends at space or punctuation */
const TAG_RE = /(^|[\s(（,，。;；、])#([\p{L}\p{N}_][\p{L}\p{N}_\-.]*)/gu
/** "PR #87": a number is not a tag (#2026plan is) */
export const isNumberTag = (t: string) => /^\p{N}+$/u.test(t)

/** the text with code, links and URLs blanked out; same length, so positions still fit */
function mask(body: string): string {
  if (!/`|\]\(|:\/\//.test(body)) return body
  const lines = body.split("\n")
  const inCode = new Set<number>()
  for (const [a, b] of fences(lines)) for (let i = a; i <= b; i++) inCode.add(i)
  return lines.map((l, i) => {
    if (inCode.has(i)) return HOLE.repeat(l.length)
    let out = "", at = 0
    for (const a of atoms(l)) { out += l.slice(at, a.start) + HOLE.repeat(a.end - a.start); at = a.end }
    return out + l.slice(at)
  }).join("\n")
}

/** start = the #; end = after the name; rawEnd also covers a trailing "." or "-" */
export type TagAt = { tag: string; start: number; end: number; rawEnd: number }
function findTags(masked: string): TagAt[] {
  const out: TagAt[] = []
  for (const m of masked.matchAll(TAG_RE)) {
    const tag = m[2].replace(/[.\-]+$/, "")
    if (!tag || isNumberTag(tag)) continue
    const start = m.index! + m[1].length
    out.push({ tag, start, end: start + 1 + tag.length, rawEnd: start + 1 + m[2].length })
  }
  return out
}
/** every #tag in the text, not those in code, links or URLs (shared result: don't change it) */
export const tagsIn = memo((body: string): readonly TagAt[] => (body.includes("#") ? findTags(mask(body)) : []))

/** the bare web addresses in one line (not those in code or inside a [link](…)), for the rich writing box */
export const urlsIn = (line: string): { start: number; end: number }[] =>
  atoms(line).filter((a) => a.span.url !== undefined && a.label === undefined).map((a) => ({ start: a.start, end: a.end }))

/** is the position inside code, a link or a URL? */
export const inAtom = (text: string, pos: number) => text[pos] !== HOLE && mask(text)[pos] === HOLE

// ---- inline ----
type Style = Pick<Span, "b" | "i" | "s" | "url">

function push(out: Span[], text: string, st: Style) {
  if (!text) return
  const last = out[out.length - 1]
  if (last && !last.tag && !last.code && last.b === st.b && last.i === st.i && last.s === st.s && last.url === st.url) last.text += text
  else out.push({ text, ...st })
}

/** where the emphasis opened at i (a run of n markers c) closes: the start of its closing markers, or -1 */
function closing(s: string, i: number, c: string, n: number): number {
  if (isSpace(s[i + n])) return -1
  const before = isWord(s[i - 1])
  if (n === 1 && before) return -1
  for (let j = i + n; j < s.length; j++) {
    if (s[j] !== c) continue
    let r = 1
    while (s[j + r] === c) r++
    const end = j + r
    const fits = r === n || (c === "*" && r === 3)
    const after = isWord(s[end])
    if (fits && !isSpace(s[j - 1]) && !(n === 1 ? after : before && after)) return end - n
    j = end - 1
  }
  return -1
}

function emphasis(s: string, st: Style, holes: Atom[], at: { n: number }, out: Span[]) {
  let i = 0, plain = 0
  const flush = (to: number) => {
    for (let k = plain; k < to; k++) {
      if (s[k] !== HOLE) {
        let e = k
        while (e < to && s[e] !== HOLE) e++
        push(out, s.slice(k, e), st)
        k = e - 1
        continue
      }
      const a = holes[at.n++]
      if (a.label !== undefined) {
        // inside a link's text: bold, italic and code, but no second link
        const inner = atoms(a.label).filter((x) => x.span.code || x.span.text === HOLE)
        let t = "", p = 0
        for (const x of inner) { t += a.label.slice(p, x.start) + HOLE; p = x.end }
        emphasis(t + a.label.slice(p), { ...st, url: a.span.url }, inner, { n: 0 }, out)
      }
      else if (a.span.tag || a.span.code || a.span.url) out.push({ ...st, ...a.span })
      else push(out, a.span.text, st)
    }
  }
  while (i < s.length) {
    const c = s[i]
    if (c !== "*" && c !== "_" && c !== "~") { i++; continue }
    let n = 1
    while (s[i + n] === c) n++
    const ok = c === "*" ? n <= 3 : c === "_" ? n === 1 : n === 2
    const j = ok ? closing(s, i, c, n) : -1
    if (j < 0) { i += n; continue }
    flush(i)
    const add: Style = c === "~" ? { s: true } : c === "_" || n === 1 ? { i: true } : n === 2 ? { b: true } : { b: true, i: true }
    emphasis(s.slice(i + n, j), { ...st, ...add }, holes, at, out)
    i = plain = j + n
  }
  flush(s.length)
}

export function parseInline(text: string): Span[] {
  const out: Span[] = []
  text.split("\n").forEach((line, li) => {
    if (li) push(out, "\n", {})
    const found = atoms(line)
    let masked = "", at = 0
    for (const a of found) { masked += line.slice(at, a.start) + HOLE.repeat(a.end - a.start); at = a.end }
    masked += line.slice(at)
    const all = [...found, ...findTags(masked).map((t): Atom => ({ start: t.start, end: t.end, span: { text: `#${t.tag}`, tag: t.tag } }))].sort((a, b) => a.start - b.start)
    let s = ""
    at = 0
    for (const a of all) { s += line.slice(at, a.start) + HOLE; at = a.end }
    emphasis(s + line.slice(at), {}, all, { n: 0 }, out)
  })
  return out
}

// ---- blocks ----
/** [indent, marker, spaces, text]; "•" needs no space after it */
export const ITEM_RE = /^([ \t　]*)([-*•]|\d{1,3}[.)])([ \t ]+|$)(.*)$/
const DOT_RE = /^([ \t　]*)(•)()(\S.*)$/
export const CHECK_RE = /^\[([ xX])\](?:\s+(.*))?$/
export const HEAD_RE = /^(#{1,3})[ \t]+(\S.*)$/
export const QUOTE_RE = /^>(?:[ \t]+(.*))?$/
export const HR_RE = /^-{3,}\s*$/
export const width = (ws: string) => [...ws].reduce((n, c) => n + (c === "\t" ? 4 : c === "　" ? 2 : 1), 0)

export const listItem = (l: string) => {
  const m = l.match(ITEM_RE) ?? l.match(DOT_RE)
  return m && m[4].trim() ? m : null
}
/** does the line start a block of its own (so text added to its end would join a list item, quote…)? */
export const isBlockLine = (l: string) => !!listItem(l) || HEAD_RE.test(l) || /^>[ \t]/.test(l) || HR_RE.test(l) || FENCE_CLOSE.test(l)
/** a line with a marker but no text: "-", "2.", "- [ ]", ">", "##" */
export const isBareMarker = (l: string) => /^\s*(?:[-*•>]|\d{1,3}[.)]|#{1,3}|[-*•][ \t]+\[[ xX]\])\s*$/.test(l)

function parse(body: string): readonly Block[] {
  const lines = body.split("\n").map((l) => l.replace(/\r$/, ""))
  const code = new Map(fences(lines))
  const out: Block[] = []
  type Open = { k: "p" | "quote" | "li"; text: string[]; block: any }
  let open: Open | null = null // the block still taking lines
  let gap = false
  let indents: number[] = [] // list nesting
  const close = () => { if (open) open.block.spans = parseInline(open.text.join("\n")); open = null }
  const add = (b: any) => { out.push({ ...b, gap: gap && out.length > 0 }); gap = false; return out[out.length - 1] }
  const start = (k: Open["k"], b: any, text: string) => { close(); open = { k, text: [text], block: add({ k, ...b, spans: [] }) } }

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const cur = open as Open | null
    if (!l.trim()) { close(); gap = true; continue }
    const end = code.get(i)
    if (end !== undefined) {
      close()
      add({ k: "code", text: lines.slice(i + 1, end).join("\n") })
      indents = []
      i = end
      continue
    }
    const item = listItem(l)
    if (item) {
      const ind = width(item[1])
      while (indents.length && ind < indents[indents.length - 1] - 1) indents.pop()
      if (!indents.length || ind >= indents[indents.length - 1] + 2) indents.push(ind)
      const c = /\d/.test(item[2]) ? null : item[4].match(CHECK_RE)
      start("li", { depth: Math.min(2, indents.length - 1), marker: /\d/.test(item[2]) ? item[2] : "•", line: i, ...(c ? { check: c[1] !== " " } : {}) }, c ? c[2] ?? "" : item[4])
      continue
    }
    // an indented line under a list item belongs to it
    if (indents.length && width(l.match(/^[ \t　]*/)![0]) >= 2) {
      if (cur?.k === "li") cur.text.push(l.trim())
      else start("li", { depth: Math.min(2, indents.length - 1), marker: "", line: i }, l.trim())
      continue
    }
    indents = []
    const h = l.match(HEAD_RE)
    if (h) { close(); add({ k: "h", level: h[1].length, spans: parseInline(h[2].replace(/[ \t]+#+[ \t]*$/, "")) }); continue }
    const qt = l.match(QUOTE_RE)
    if (qt && (qt[1]?.trim() || cur?.k === "quote")) {
      if (cur?.k === "quote") cur.text.push(qt[1] ?? "")
      else start("quote", {}, qt[1])
      continue
    }
    if (HR_RE.test(l) && lines.some((x) => x.trim() && !HR_RE.test(x))) { close(); add({ k: "hr" }); continue }
    if (cur?.k === "p") cur.text.push(l)
    else start("p", {}, l)
  }
  close()
  number(out)
  return out
}

/** numbers as written, but a repeated or lower one continues the list (1. 1. 1. → 1. 2. 3.) */
function number(blocks: Block[]) {
  const last: (number | undefined)[] = []
  for (const b of blocks) {
    if (b.k !== "li") { last.length = 0; continue }
    last.length = Math.min(last.length, b.depth + 1)
    if (b.marker === "") continue
    const n = parseInt(b.marker, 10)
    if (Number.isNaN(n)) { last[b.depth] = undefined; continue }
    const prev = last[b.depth]
    const v = prev !== undefined && n <= prev ? prev + 1 : n
    last[b.depth] = v
    b.marker = `${v}${b.marker.slice(-1)}`
  }
}

/** the note as blocks (remembered by text: shared result, don't change it) */
export const parseRich = memo(parse)

/** one paragraph and nothing else: shown exactly like a plain note */
export const isSimple = (blocks: readonly Block[]) => blocks.length === 0 || (blocks.length === 1 && blocks[0].k === "p")

/** tick or untick the checklist item on this line of the body */
export function toggleCheck(body: string, line: number): string {
  const lines = body.split("\n")
  if (lines[line] === undefined) return body
  lines[line] = lines[line].replace(/^(\s*[-*•][ \t ]*\[)([ xX])(\])/, (_, a, x, b) => `${a}${x === " " ? "x" : " "}${b}`)
  return lines.join("\n")
}

/** the words only, for short previews and labels: no markers, one line per block line, no empty lines */
export const plain = memo((body: string): string =>
  parseRich(body).map((b) => (b.k === "hr" ? "" : b.k === "code" ? b.text : b.spans.map((s) => s.text).join(""))).join("\n")
    .split(RAW).join("").split("\n").map((l) => l.trimEnd()).filter((l) => l.trim()).join("\n"))

/** the note as plain words to read and to select a part of (ui/TextPage): no Markdown marks. A list item keeps its bullet
 *  or number and its depth, a box its tick, a link its address; blank lines stay where they were written */
export const readable = memo((body: string): string =>
  parseRich(body).map((b, i) => {
    const words = b.k === "hr" ? "———" : b.k === "code" ? b.text : b.spans.map((s) => (s.url && s.url !== s.text ? `${s.text} (${s.url})` : s.text)).join("")
    const lead = b.k !== "li" ? "" : "  ".repeat(b.depth) + (b.check !== undefined ? (b.check ? "☑ " : "☐ ") : b.marker ? `${b.marker} ` : "  ")
    return (b.gap && i ? "\n" : "") + lead + words
  }).join("\n").split(RAW).join(""))
