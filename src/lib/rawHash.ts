/**
 * A pasted "#word" is just text; only a typed one is a tag. The body keeps an invisible mark (U+2060, zero width) right
 * after such a #, so every device reads it as plain text without any extra field. Typing "\#word" does the same.
 * Pure: unit-tested in rawHash.test.ts.
 */
import { applyEdit, type Edit } from "./compose"
import { inAtom, RAW, tagsIn } from "./rich"

const LOST = /(^|[^#])\u2060|\u2060(?![\p{L}\p{N}_])/gu
const ESCAPED = /\\#(?=[\p{L}\p{N}_])/gu

/** the text without the marks: for the clipboard */
export const unmark = (t: string) => t.split(RAW).join("")

/** what was last copied or cut in the app, with its marks: pasted back, it keeps its tags */
let own = ""
export const rememberCopy = (t: string) => { if (t.includes("#")) own = t }
const ownCopy = (pasted: string) => (own && unmark(own).trim() === unmark(pasted).trim() ? own.trim() : null)

/** the paste `e` on `text`, with every # that would become a tag marked as plain text */
export function pasteRaw(text: string, e: Edit): Edit {
  if (!e.insert.includes("#")) return e
  const mine = ownCopy(e.insert)
  if (mine) {
    const i = e.insert.search(/\S/)
    const insert = e.insert.slice(0, i) + mine + e.insert.slice(e.insert.trimEnd().length)
    return { ...e, insert, start: e.from + insert.length, end: e.from + insert.length }
  }
  let insert = e.insert, added = 0
  for (const t of [...tagsIn(applyEdit(text, e))].reverse()) {
    const at = t.start - e.from + 1
    if (at < 1 || at > e.insert.length) continue
    insert = insert.slice(0, at) + RAW + insert.slice(at)
    added++
  }
  return added ? { ...e, insert, start: e.start + added, end: e.end + added } : e
}

/** a change reported by the text field: what was inserted where */
function change(prev: string, next: string): Edit {
  const max = Math.min(prev.length, next.length)
  let a = 0, b = 0
  while (a < max && prev[a] === next[a]) a++
  while (b < max - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++
  const insert = next.slice(a, next.length - b)
  return { from: a, to: prev.length - b, insert, start: a + insert.length, end: a + insert.length }
}

/** the text after a change in the field, and the cursor; null = nothing to correct. Several characters with a # at once
 *  are a paste (phones report it no other way). "\#word" loses its backslash; a mark whose # or word is gone goes too,
 *  so a # typed there again starts a tag. */
export function typed(prev: string, next: string): { text: string; cursor: number } | null {
  if (!next.includes("#") && !next.includes(RAW) && !prev.includes("#")) return null
  const e = change(prev, next)
  if (e.to > e.from) rememberCopy(prev.slice(e.from, e.to)) // perhaps a cut
  const p = e.insert.length > 1 ? pasteRaw(prev, e) : e
  let text = applyEdit(prev, p), cursor = p.end
  const replace = (from: number, to: number, by: string) => {
    text = text.slice(0, from) + by + text.slice(to)
    if (cursor >= to) cursor += by.length - (to - from)
    else if (cursor > from) cursor = from + by.length
  }
  for (const m of [...text.matchAll(ESCAPED)].reverse()) if (!inAtom(text, m.index!)) replace(m.index!, m.index! + 2, `#${RAW}`)
  for (const m of [...text.matchAll(LOST)].reverse()) { const at = m.index! + m[0].length - 1; replace(at, at + 1, "") }
  return text === next ? null : { text, cursor }
}
