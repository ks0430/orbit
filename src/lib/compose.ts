/**
 * Writing helpers for the composer: list continuation, bold / italic / link / list buttons, "/" commands, paste. Each returns an
 * Edit (replace from…to with `insert`, then select start…end), so the web can apply it with the browser's undo intact.
 * Pure: unit-tested in compose.test.ts.
 */
import { inAtom, inFence, isUrl, ITEM_RE } from "./rich"

export type Edit = { from: number; to: number; insert: string; start: number; end: number }
export const applyEdit = (text: string, e: Edit) => text.slice(0, e.from) + e.insert + text.slice(e.to)

const lineStart = (t: string, p: number) => (p > 0 ? t.lastIndexOf("\n", p - 1) + 1 : 0)
const lineEnd = (t: string, p: number) => { const i = t.indexOf("\n", p); return i < 0 ? t.length : i }
const CHECK_PRE = /^\[[ xX]\](?:[ \t]+|$)/

/** a list line as {indent, marker, pre: everything before the text, check} */
function item(line: string) {
  const m = line.match(ITEM_RE)
  if (!m) return null
  const check = /\d/.test(m[2]) ? null : m[4].match(CHECK_PRE)
  const pre = m[1].length + m[2].length + m[3].length + (check ? check[0].length : 0)
  return { indent: m[1], marker: m[2], space: m[3] || " ", check: !!check, pre, text: line.slice(pre) }
}

/** a new line at start…end inside a list: the next item, or (on an empty item) the end of the list. null = a normal new line */
export function newLine(text: string, start: number, end: number): Edit | null {
  const a = lineStart(text, start)
  const line = text.slice(a, lineEnd(text, start))
  const it = item(line)
  if (!it || start - a < it.pre || inFence(text, start)) return null
  if (!it.text.trim() && end <= a + line.length) return { from: a, to: a + line.length, insert: "", start: a, end: a }
  const marker = /\d/.test(it.marker) ? `${parseInt(it.marker, 10) + 1}${it.marker.slice(-1)}` : it.marker
  const insert = `\n${it.indent}${marker}${it.space}${it.check ? "[ ] " : ""}`
  const c = start + insert.length
  return { from: start, to: end, insert, start: c, end: c }
}

/** phones (no usable key event): was this change a single new line typed at the selection? then the list edit, on `prev` */
export function newLineTyped(prev: string, next: string, sel: { start: number; end: number }): Edit | null {
  const at = (s: number, e: number) => next === `${prev.slice(0, s)}\n${prev.slice(e)}`
  if (sel.start <= prev.length && at(sel.start, sel.end)) return newLine(prev, sel.start, sel.end)
  if (next.length !== prev.length + 1) return null
  // the selection event can lag behind fast typing: find the new line itself
  let i = 0
  while (i < prev.length && prev[i] === next[i]) i++
  return at(i, i) ? newLine(prev, i, i) : null
}

/** the draft as it is saved: trimmed, without the empty "- " a new line just added at the end of a list */
export function tidyDraft(draft: string): string {
  const body = draft.trim()
  const i = body.lastIndexOf("\n")
  if (i < 0) return body
  const last = item(body.slice(i + 1))
  if (!last || last.text.trim()) return body
  const before = body.slice(0, i).trimEnd()
  return item(before.slice(lineStart(before, before.length))) ? before : body
}

// ---- bold / italic ----
const stars = (t: string, from: number, dir: 1 | -1) => {
  let n = 0
  while (t[from + (dir > 0 ? n : -n - 1)] === "*") n++
  return n
}
const has = (n: number, mark: string) => (mark === "**" ? n >= 2 : n % 2 === 1)

/** wrap or unwrap the selection with ** or *; nothing selected = an empty pair to type in (or step out of one) */
export function toggleMark(text: string, start: number, end: number, mark: "**" | "*"): Edit {
  const m = mark.length
  if (start === end) {
    const l = stars(text, start, -1), r = stars(text, start, 1)
    if (has(Math.min(l, r), mark)) return { from: start - m, to: start + m, insert: "", start: start - m, end: start - m }
    if (!l && has(r, mark) && text.slice(lineStart(text, start), start).includes(mark)) return { from: start, to: start, insert: "", start: start + m, end: start + m }
    return { from: start, to: start, insert: mark + mark, start: start + m, end: start + m }
  }
  // each line on its own, after its list / heading / quote marker and without the spaces around it
  const parts: { s: number; e: number; on: "out" | "in" | null }[] = []
  for (let a = start; a <= end;) {
    const b = Math.min(end, lineEnd(text, a))
    let s = a, e = b
    if (s === lineStart(text, s)) s += text.slice(s, e).match(/^\s*(?:(?:[-*•]|\d{1,3}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|#{1,3}[ \t]+|>[ \t]+)?/)![0].length
    while (s < e && /\s/.test(text[s])) s++
    while (e > s && /\s/.test(text[e - 1])) e--
    if (s < e) {
      const out = Math.min(stars(text, s, -1), stars(text, e, 1))
      const inn = Math.min(stars(text, s, 1), stars(text, e, -1))
      parts.push({ s, e, on: has(out, mark) ? "out" : has(inn, mark) && e - s > 2 * m ? "in" : null })
    }
    a = b + 1
  }
  if (!parts.length) return { from: start, to: start, insert: "", start, end }
  const off = parts.every((p) => p.on)
  const from = off && parts[0].on === "out" ? parts[0].s - m : parts[0].s
  const lastP = parts[parts.length - 1]
  const to = off && lastP.on === "out" ? lastP.e + m : lastP.e
  let insert = "", at = from
  for (const p of parts) {
    const s = off && p.on === "out" ? p.s - m : p.s, e = off && p.on === "out" ? p.e + m : p.e
    const t = text.slice(p.s, p.e)
    insert += text.slice(at, s) + (off ? (p.on === "in" ? t.slice(m, -m) : t) : p.on ? t : mark + t + mark)
    at = e
  }
  const one = parts.length === 1 && !off
  return { from, to, insert, start: from + (one ? m : 0), end: from + insert.length - (one ? m : 0) }
}

// ---- link ----
export function addLink(text: string, start: number, end: number): Edit {
  const sel = text.slice(start, end)
  if (isUrl(sel)) return { from: start, to: end, insert: `[](${sel})`, start: start + 1, end: start + 1 }
  const insert = `[${sel}](https://)`
  const url = start + sel.length + 3
  // with a text: the address is selected, ready to paste over
  return { from: start, to: end, insert, ...(sel ? { start: url, end: url + 8 } : { start: start + 1, end: start + 1 }) }
}

/** a URL pasted over selected text makes a link */
export function pasteUrl(text: string, start: number, end: number, pasted: string): Edit | null {
  const sel = text.slice(start, end), url = pasted.trim()
  if (!sel.trim() || /[\n\[\]]/.test(sel) || /^https?:\/\//i.test(sel.trim()) || !isUrl(url) || inFence(text, start)) return null
  const insert = `[${sel}](${url.replace(/\(/g, "%28").replace(/\)/g, "%29")})`
  return { from: start, to: end, insert, start: start + insert.length, end: start + insert.length }
}

/** converted rich text at the selection; lists, headings… start on their own line */
export function pasteBlocks(text: string, start: number, end: number, md: string): Edit {
  const block = md.includes("\n") || !!item(md) || /^(#{1,3}|>) /.test(md)
  const before = block && text.slice(lineStart(text, start), start).trim() ? "\n" : ""
  const after = block && text.slice(end, lineEnd(text, end)).trim() ? "\n" : ""
  const insert = before + md + after
  const c = start + insert.length
  return { from: start, to: end, insert, start: c, end: c }
}

// ---- lists ----
export type ListKind = "bullet" | "number" | "check"

/** turn the selected lines into this kind of list, or back into plain lines when they all are already */
export function toggleList(text: string, start: number, end: number, kind: ListKind): Edit {
  const from = lineStart(text, start)
  const to = lineEnd(text, end > start && text[end - 1] === "\n" ? end - 1 : end)
  const lines = text.slice(from, to).split("\n")
  const kindOf = (l: string): ListKind | null => { const it = item(l); return !it ? null : it.check ? "check" : /\d/.test(it.marker) ? "number" : "bullet" }
  const skip = (l: string) => lines.length > 1 && !l.trim()
  const off = lines.every((l) => skip(l) || kindOf(l) === kind)
  let n = 1, first = 0
  if (kind === "number" && !off && from > 0) { // carry on from a numbered line just above
    const up = item(text.slice(lineStart(text, from - 1), from - 1))
    if (up && /\d/.test(up.marker)) n = parseInt(up.marker, 10) + 1
  }
  const next = lines.map((l, i) => {
    if (skip(l)) return l
    const it = item(l)
    const indent = it ? it.indent : l.match(/^\s*/)![0]
    const rest = it ? it.text : l.slice(indent.length)
    const r = indent + (off ? "" : kind === "bullet" ? "- " : kind === "check" ? "- [ ] " : `${n++}. `) + rest
    if (i === 0) first = r.length - l.length
    return r
  })
  const insert = next.join("\n")
  if (start !== end) return { from, to, insert, start: from, end: from + insert.length }
  const c = Math.max(from, start + first)
  return { from, to, insert, start: c, end: c }
}

// ---- title, quote, code block, divider ----
/** what a line starts with as a block: its indent and a list / title / quote marker */
const BLOCK_PRE = /^[ \t　]*(?:(?:[-*•]|\d{1,3}[.)])(?:[ \t]+(?:\[[ xX]\](?:[ \t]+|$))?|$)|#{1,3}(?:[ \t]+|$)|>(?:[ \t]+|$))?/

/** make the selected lines a title ("# ") or a quote ("> ") in place of the marker they had, or plain lines again when
 *  they all are one already */
export function toggleBlock(text: string, start: number, end: number, mark: "#" | ">"): Edit {
  const from = lineStart(text, start)
  const to = lineEnd(text, end > start && text[end - 1] === "\n" ? end - 1 : end)
  const lines = text.slice(from, to).split("\n")
  const is = (l: string) => l[0] === mark && /^[ \t]|^$/.test(l.slice(1))
  const skip = (l: string) => lines.length > 1 && !l.trim()
  const off = lines.every((l) => skip(l) || is(l))
  let first = 0, pre = 0
  const next = lines.map((l, i) => {
    if (skip(l)) return l
    const r = (off ? "" : `${mark} `) + l.slice(l.match(BLOCK_PRE)![0].length)
    if (i === 0) { first = r.length - l.length; pre = off ? 0 : 2 }
    return r
  })
  const insert = next.join("\n")
  if (start !== end) return { from, to, insert, start: from, end: from + insert.length }
  const c = Math.max(from + pre, start + first)
  return { from, to, insert, start: c, end: c }
}

/** the selected lines inside a ``` block (an empty line: an empty block); the cursor stays in the text */
export function codeBlock(text: string, start: number, end: number): Edit {
  const from = lineStart(text, start)
  const to = lineEnd(text, end > start && text[end - 1] === "\n" ? end - 1 : end)
  const body = text.slice(from, to)
  const insert = `\`\`\`\n${body}\n\`\`\``
  return start === end ? { from, to, insert, start: start + 4, end: start + 4 } : { from, to, insert, start: from + 4, end: from + 4 + body.length }
}

/** a --- line under the current one (in its place when it is empty); the cursor on a new line after it */
export function divider(text: string, start: number, end: number): Edit {
  const from = lineStart(text, start), to = lineEnd(text, end)
  const line = text.slice(from, to)
  const insert = `${line.trim() ? `${line}\n` : ""}---\n`
  const c = from + insert.length
  return { from, to, insert, start: c, end: c }
}

// ---- "/" commands ----
export type SlashKind = "title" | "bullet" | "number" | "check" | "quote" | "code" | "divider" | "bold" | "italic" | "link"
/** the commands that mark the note instead of formatting its words: a status (To do · Doing · Done) or Important */
export type SlashMark = "todo" | "doing" | "done" | "star"
export type SlashItem = SlashMark | SlashKind
export const isMark = (k: SlashItem): k is SlashMark => k === "todo" || k === "doing" || k === "done" || k === "star"
/** in the menu's order (the marks first): what each one types (shown in grey) and other words that find it */
export const SLASH: readonly { kind: SlashItem; hint: string; keys: readonly string[] }[] = [
  { kind: "todo", hint: "/todo", keys: ["todo", "to-do"] },
  { kind: "doing", hint: "/doing", keys: ["doing", "progress", "wip"] },
  { kind: "done", hint: "/done", keys: ["done", "finished", "complete"] },
  { kind: "star", hint: "/star", keys: ["star", "important", "imp"] },
  { kind: "title", hint: "#", keys: ["h1", "heading", "header", "#"] },
  { kind: "bullet", hint: "-", keys: ["ul", "list", "-", "无序列表", "列表"] },
  { kind: "number", hint: "1.", keys: ["ol", "list", "1", "1.", "有序列表"] },
  { kind: "check", hint: "[ ]", keys: ["todo", "task", "checkbox", "check", "list", "[]", "任务", "清单"] },
  { kind: "quote", hint: ">", keys: ["blockquote", ">"] },
  { kind: "code", hint: "```", keys: ["pre", "```", "`"] },
  { kind: "divider", hint: "---", keys: ["hr", "line", "rule", "---", "-", "分隔线", "横线"] },
  { kind: "bold", hint: "**", keys: ["b", "strong", "**", "粗体"] },
  { kind: "italic", hint: "*", keys: ["i", "em", "*"] },
  { kind: "link", hint: "[ ]( )", keys: ["url", "http", "网址"] },
]
const STATUSES = new Set<SlashItem>(["todo", "doing", "done"])

/** the "/word" being typed at the cursor, if any: {start: the slash, query: the letters after it}. Only at the start of a
 *  line or after a space ("and/or", "https://a/b" are not commands), never in code, a link or a URL */
export function slashAtCursor(text: string, cursor: number): { start: number; query: string } | null {
  const a = lineStart(text, cursor)
  const m = text.slice(a, cursor).match(/(?:^|\s)\/([^\s\/]{0,24})$/)
  if (!m) return null
  const start = cursor - m[1].length - 1
  if (inFence(text, cursor) || inAtom(text, start)) return null
  if ((text.slice(a, start).split("`").length - 1) % 2) return null // inline code still being typed
  return { start, query: m[1] }
}

/** the commands a query finds, the best first: an exact name or keyword, then names that start with it, then a word of
 *  the name or a keyword that does (Chinese: anywhere in the name). The statuses found stay together, in their own
 *  order ("/do": To do · Doing · Done), where the best of them ranks. `names` = each command's name in every language */
export function slashFilter(query: string, names: Record<SlashItem, readonly string[]>): SlashItem[] {
  const q = query.toLowerCase()
  if (!q) return SLASH.map((s) => s.kind)
  const ascii = /^[\x00-\x7f]*$/.test(q)
  const rank = (s: (typeof SLASH)[number]) => {
    const ns = names[s.kind].map((n) => n.toLowerCase())
    if (ns.includes(q) || s.keys.includes(q)) return 0
    if (ns.some((n) => n.startsWith(q) || n.replace(/\s+/g, "").startsWith(q))) return 1
    if (s.keys.some((k) => k.startsWith(q)) || ns.some((n) => (ascii ? n.split(/\s+/).some((w) => w.startsWith(q)) : n.includes(q)))) return 2
    return -1
  }
  const found = SLASH.map((s, i) => ({ kind: s.kind, r: rank(s), i })).filter((x) => x.r >= 0)
  const best = Math.min(...found.filter((x) => STATUSES.has(x.kind)).map((x) => x.r))
  for (const x of found) if (STATUSES.has(x.kind)) x.r = best
  return found.sort((x, y) => x.r - y.r || x.i - y.i).map((x) => x.kind)
}

/** the mark whose own word this is ("done", "完成", "imp"…): typed in full and followed by a space, it is picked */
export function slashExact(query: string, names: Record<SlashItem, readonly string[]>): SlashMark | null {
  const q = query.toLowerCase()
  if (!q) return null
  const s = SLASH.find((x) => isMark(x.kind) && (x.keys.includes(q) || names[x.kind].some((n) => n.toLowerCase() === q)))
  return s ? (s.kind as SlashMark) : null
}

/** a mark picked: the "/word" (start…cursor) goes, and a space after it when there is one before it as well */
export function slashMarkEdit(text: string, start: number, cursor: number): Edit {
  const gap = (start === 0 || /\s/.test(text[start - 1])) && /[ \t\u00a0]/.test(text[cursor] ?? "") ? 1 : 0
  return { from: start, to: cursor + gap, insert: "", start, end: start }
}

/** phones (no usable key event): was this change a space typed just after a mark's whole "/word"? then the mark and the
 *  edit that takes the "/word " away again, on `next` */
export function slashSpaceTyped(prev: string, next: string, names: Record<SlashItem, readonly string[]>): { mark: SlashMark; edit: Edit } | null {
  if (next.length !== prev.length + 1) return null
  let i = 0
  while (i < prev.length && prev[i] === next[i]) i++
  if (!/[ \u00a0]/.test(next[i]) || next.slice(i + 1) !== prev.slice(i)) return null
  const at = slashAtCursor(prev, i)
  const mark = at && slashExact(at.query, names)
  if (!at || !mark) return null
  return { mark, edit: { from: at.start, to: i + 1, insert: "", start: at.start, end: at.start } }
}

/** pick a command: the "/word" (start…cursor) goes and the format is put there, as one edit of the text as it is */
export function slashEdit(text: string, start: number, cursor: number, kind: SlashKind): Edit {
  const t = text.slice(0, start) + text.slice(cursor)
  const e = kind === "bold" ? toggleMark(t, start, start, "**") : kind === "italic" ? toggleMark(t, start, start, "*") : kind === "link" ? addLink(t, start, start)
    : kind === "title" ? toggleBlock(t, start, start, "#") : kind === "quote" ? toggleBlock(t, start, start, ">")
    : kind === "code" ? codeBlock(t, start, start) : kind === "divider" ? divider(t, start, start) : toggleList(t, start, start, kind)
  const next = applyEdit(t, e)
  let a = 0, z = 0
  while (a < text.length && a < next.length && text[a] === next[a]) a++
  while (z < text.length - a && z < next.length - a && text[text.length - 1 - z] === next[next.length - 1 - z]) z++
  return { from: a, to: text.length - z, insert: next.slice(a, next.length - z), start: e.start, end: e.end }
}
