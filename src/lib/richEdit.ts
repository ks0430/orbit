/**
 * What the rich writing box does to its state: Markdown typed at the start of a line or around words becomes the
 * format at once, the format buttons and "/" commands, paste and copy, and how Enter, Backspace and Tab act in a list,
 * a quote or a code block. Each $… function runs inside an editor update. Uses the editor state only (no page), so the
 * tests can drive it in Lexical's headless mode (richEdit.test.ts). Loaded with the rich box only (see richState.ts).
 */
import { $isLinkNode, $toggleLink } from "@lexical/link"
import { $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode } from "@lexical/rich-text"
import {
  $createNodeSelection, $createParagraphNode, $getRoot, $getSelection, $isElementNode, $isLineBreakNode, $isNodeSelection, $isParagraphNode, $isRangeSelection,
  $isTextNode, $setSelection, type ElementNode, type LexicalNode, type PointType, type RangeSelection, type TextFormatType,
} from "lexical"
import type { SlashKind } from "./compose"
import { htmlToMd } from "./htmlToMd"
import { pasteRaw, rememberCopy, unmark } from "./rawHash"
import { HR_RE, isUrl, RAW } from "./rich"
import { docToMd, inlineSource, mdToDoc, reread, textOf, type ItemKind, type Line, type Run } from "./richDoc"
import { $blocks, $codeText, $createCodeBlockNode, $createDividerNode, $createItemNode, $inline, $isCodeBlockNode, $isDividerNode, $isItemNode, $isWordsBlock, $lines, $runs, type ItemNode } from "./richState"

// ---- places in a line ----
/** the block at the top of the editor that holds this node */
export function $topBlock(n: LexicalNode | null): LexicalNode | null {
  let top = n
  while (top && top.getParent() && top.getParent()!.getKey() !== "root") top = top.getParent()
  return top && top.getParent() ? top : null
}

/** how many characters of the block come before this point (a line break counts as one) */
export function $offsetIn(block: ElementNode, point: PointType): number {
  const key = point.key
  let at = 0, found = -1
  const walk = (n: LexicalNode): boolean => {
    if (n.getKey() === key) {
      if (point.type === "text") found = at + point.offset
      else {
        const kids = $isElementNode(n) ? n.getChildren() : []
        for (let i = 0; i < point.offset && i < kids.length; i++) at += kids[i].getTextContentSize()
        found = at
      }
      return true
    }
    if ($isElementNode(n)) return n.getChildren().some(walk)
    at += n.getTextContentSize()
    return false
  }
  walk(block)
  return Math.max(0, found)
}

/** select start…end (characters of the block); a place between two text nodes is the end of the first */
export function $selectIn(block: ElementNode, start: number, end = start): RangeSelection {
  const point = (offset: number): [string, number, "text" | "element"] => {
    let at = 0, out: [string, number, "text" | "element"] | null = null, last: [string, number, "text" | "element"] | null = null
    const walk = (n: LexicalNode): boolean => {
      if ($isTextNode(n)) {
        const size = n.getTextContentSize()
        if (offset <= at + size) { out = [n.getKey(), offset - at, "text"]; return true }
        at += size
        last = [n.getKey(), size, "text"]
        return false
      }
      if ($isElementNode(n)) {
        if (!n.getChildrenSize() && n.getKey() !== block.getKey()) return false
        return n.getChildren().some(walk)
      }
      // a line break (or another leaf): a place right before it is in its parent
      if (offset <= at) { out = [n.getParentOrThrow().getKey(), n.getIndexWithinParent(), "element"]; return true }
      at += n.getTextContentSize()
      last = [n.getParentOrThrow().getKey(), n.getIndexWithinParent() + 1, "element"]
      return false
    }
    walk(block)
    return out ?? last ?? [block.getKey(), 0, "element"]
  }
  const sel = block.select()
  sel.anchor.set(...point(start))
  sel.focus.set(...point(end))
  return sel
}

/** the selection's first and last point, in the order of the text (the editor gives them as they were dragged) */
export const $ends = (sel: RangeSelection): [PointType, PointType] => (sel.isBackward() ? [sel.focus, sel.anchor] : [sel.anchor, sel.focus])

export type Caret = { sel: RangeSelection; block: ElementNode; /** the cursor's place in the block's text */ offset: number }
/** the selection's moving end (the cursor) and its line */
export function $caret(): Caret | null {
  const sel = $getSelection()
  if (!$isRangeSelection(sel)) return null
  const block = $topBlock(sel.focus.getNode())
  if (!$isElementNode(block)) return null
  return { sel, block, offset: $offsetIn(block, sel.focus) }
}

/** the blocks the selection touches, in order */
export function $selectedBlocks(): LexicalNode[] {
  const sel = $getSelection()
  if ($isNodeSelection(sel)) return sel.getNodes().map($topBlock).filter((n): n is LexicalNode => !!n)
  if (!$isRangeSelection(sel)) return []
  const [a, b] = $ends(sel)
  const first = $topBlock(a.getNode()), last = $topBlock(b.getNode())
  if (!first || !last) return []
  const out: LexicalNode[] = []
  for (let n: LexicalNode | null = first; n; n = n.getNextSibling()) {
    out.push(n)
    if (n.is(last)) break
  }
  return out
}

/** what the composer needs to know about the cursor: the words of its line before and after it; `atom` = in code or a
 *  link, where no #tag or "/" command starts */
export type CaretInfo = { before: string; after: string; collapsed: boolean; atom: boolean }
export function $caretInfo(): CaretInfo | null {
  const c = $caret()
  if (!c) return null
  const text = c.block.getTextContent()
  const a = text.lastIndexOf("\n", c.offset - 1) + 1, z = text.indexOf("\n", c.offset)
  const node = c.sel.focus.getNode()
  const atom = $isCodeBlockNode(c.block) || ($isTextNode(node) && node.hasFormat("code")) || $isLinkNode(node.getParent()) || $isLinkNode(node)
  return { before: text.slice(a, c.offset), after: text.slice(c.offset, z < 0 ? text.length : z), collapsed: c.sel.isCollapsed(), atom }
}

// ---- one line's kind ----
/** put `next` in the place of `block`, with its words */
function $retype<T extends ElementNode>(block: ElementNode, next: T): T {
  return block.replace(next, true)
}
const $toParagraph = (block: ElementNode) => $retype(block, $createParagraphNode())

type BlockKind = "title" | "quote" | ItemKind
const isKind = (b: LexicalNode, kind: BlockKind) =>
  kind === "title" ? $isHeadingNode(b) && b.getTag() === "h1" : kind === "quote" ? $isQuoteNode(b) : $isItemNode(b) && b.getKind() === kind

function $toKind(b: ElementNode, kind: BlockKind): ElementNode {
  if (kind === "title") return $retype(b, $createHeadingNode("h1"))
  if (kind === "quote") return $retype(b, $createQuoteNode())
  if ($isItemNode(b)) return b.setKind(kind).setChecked(false)
  return $retype(b, $createItemNode(kind))
}

/** a format button or "/" command for whole lines: the selected lines become that kind, or plain lines again when
 *  they all are it already */
export function $applyBlock(kind: BlockKind | "code" | "divider"): void {
  const blocks = $selectedBlocks()
  if (!blocks.length) return
  if (kind === "divider") {
    const at = blocks[blocks.length - 1], hr = $createDividerNode()
    if ($isParagraphNode(at) && !at.getTextContent().trim()) { at.insertBefore(hr); at.selectStart(); return }
    at.insertAfter(hr)
    const next = hr.getNextSibling()
    if ($isElementNode(next) && !next.getTextContent()) { next.selectStart(); return }
    const p = $createParagraphNode()
    hr.insertAfter(p)
    p.select()
    return
  }
  if (kind === "code") {
    if (blocks.every($isCodeBlockNode)) { blocks.forEach((b) => b.collapseAtStart()); return }
    const text = blocks.filter((b) => !$isDividerNode(b)).map((b) => b.getTextContent()).join("\n")
    const code = $createCodeBlockNode().append(...$codeText(text))
    blocks[0].insertBefore(code)
    blocks.forEach((b) => b.remove())
    code.selectEnd()
    return
  }
  const lines = blocks.filter($isWordsBlock)
  const skip = (b: ElementNode) => lines.length > 1 && !b.getTextContent().trim()
  const off = lines.every((b) => skip(b) || isKind(b, kind))
  for (const b of lines) if (!skip(b)) off ? $toParagraph(b) : $toKind(b, kind)
}

// ---- words: bold, italic, link ----
/** read the line's words again as Markdown: markers typed by hand that now close become the format, and a format the
 *  Markdown cannot say becomes its markers (what the note will show). The cursor stays with its letters. */
export function $rereadBlock(block: ElementNode, typing = false): boolean {
  if (!$isWordsBlock(block)) return false
  const runs = $runs(block)
  const next = reread(runs)
  if (!next) return false
  const sel = $getSelection()
  const inside = (p: PointType) => { const top = $topBlock(p.getNode()); return !!top && top.is(block) }
  const range = $isRangeSelection(sel) && inside(sel.anchor) && inside(sel.focus) ? [$offsetIn(block, sel.anchor), $offsetIn(block, sel.focus)] : null
  // where each letter of the line as written lands in the new words (the new words are the written line less markers)
  const { md, at } = inlineSource(runs)
  const text = textOf(next)
  const to: number[] = []
  for (let i = 0, j = 0; i < md.length; i++) to.push(j < text.length && md[i] === text[j] ? j++ : -1)
  const move = (offset: number) => {
    let p = 0 // the place in the written line right after the letter before the cursor
    if (offset > 0) { const i = at.indexOf(offset - 1); p = i < 0 ? md.length : i + 1 }
    let n = 0
    for (let i = 0; i < p; i++) if (to[i] >= 0) n++
    return n
  }
  block.clear()
  block.append(...$inline(next))
  if (range) {
    const s = $selectIn(block, move(range[0]), move(range[1]))
    if (typing && s.isCollapsed()) s.setFormat(0) // what is typed after a closing marker is plain again
  }
  return true
}

/** the cursor has left a line that was written in: the line shows as the note will. A plain line that is a title, a
 *  list item, a quote or a divider as it is written (markers that came in one go: an IME, an undo) becomes that, and
 *  the words are read again as Markdown. What the box gives back as Markdown stays the same letters. */
export function $rereadLine(block: ElementNode): boolean {
  const sel = $getSelection()
  const here = $isRangeSelection(sel) && [sel.anchor, sel.focus].some((p) => block.is($topBlock(p.getNode()))) // back in it already
  if (!here && $isParagraphNode(block)) {
    const md = docToMd($lines(block))
    if (HR_RE.test(md)) { block.replace($createDividerNode(md)); return true } // (a divider is one only beside other words: not asked of this line alone)
    const doc = mdToDoc(md)
    if (doc.length === 1 && doc[0].k !== "p" && doc[0].k !== "code") { block.replace($blocks(doc)[0]); return true }
  }
  return $rereadBlock(block)
}

const INLINE: Partial<Record<TextFormatType, true>> = { bold: true, italic: true, strikethrough: true, code: true }

/** bold / italic (also strike and code): on the selection, or for what is typed next */
export function $formatWords(format: TextFormatType): void {
  const sel = $getSelection()
  if (!$isRangeSelection(sel) || !INLINE[format]) return
  const blocks = $selectedBlocks()
  if (blocks.some($isCodeBlockNode)) return
  sel.formatText(format)
  if (!sel.isCollapsed()) for (const b of blocks) if ($isWordsBlock(b)) $rereadBlock(b)
}

/** the link button: as in the plain box, the Markdown of a link with its address ready to be pasted or typed over
 *  (a link has no other place to give its address); it turns into the link when the address is in */
export function $link(): void {
  const c = $caret()
  if (!c || $isCodeBlockNode(c.block)) return
  const { sel } = c
  const [a, b] = $ends(sel)
  const first = $topBlock(a.getNode())
  if (!first || !first.is($topBlock(b.getNode())) || !$isElementNode(first)) return
  const start = $offsetIn(first, a)
  const words = sel.getTextContent()
  if (isUrl(words)) { sel.insertText(`[](${words})`); $selectIn(first, start + 1); return }
  sel.insertText(`[${words}](https://)`)
  if (words) $selectIn(first, start + words.length + 3, start + words.length + 11)
  else $selectIn(first, start + 1)
}

// ---- typing ----
/** take away the `n` characters before the cursor and the `after` ones after it, and put `text` there */
export function $replaceAround(n: number, after: number, text: string): void {
  const c = $caret()
  if (!c) return
  $selectIn(c.block, Math.max(0, c.offset - n), c.offset + after).insertText(text)
}

const MARKERS = "*_~`)"

/** right after a key: does the line now start with a block's marker, or close a pair of markers? (a quick look,
 *  before an update is started for it) */
export function $wantsShortcut(): boolean {
  const c = $caret()
  if (!c || !c.sel.isCollapsed() || !$isWordsBlock(c.block) || !c.offset) return false
  const text = c.block.getTextContent(), last = text[c.offset - 1]
  if (MARKERS.includes(last)) return true
  if (c.offset > 6) return /\\#[\p{L}\p{N}_]$/u.test(text.slice(0, c.offset))
  return last === " " || text === "```" || text === "---" || /\\#[\p{L}\p{N}_]$/u.test(text.slice(0, c.offset))
}

/** Markdown just typed becomes its format: "# " "- " "1. " "[] " "> " at the start of a line, ``` and --- alone on
 *  one, and **bold** *italic* ~~strike~~ `code` [text](url) when their closing marker is typed. True = it did */
export function $shortcut(): boolean {
  const c = $caret()
  if (!c || !c.sel.isCollapsed() || !$isWordsBlock(c.block)) return false
  const { block, offset } = c
  const text = block.getTextContent(), before = text.slice(0, offset)
  const first = block.getFirstDescendant()
  const plainStart = $isTextNode(first) && !first.hasFormat("code") && !$isLinkNode(first.getParent())
  /** the marker goes, the line becomes `next` */
  const turn = (next: ElementNode) => {
    $selectIn(block, 0, offset).removeText()
    $retype(block, next).selectStart()
    return true
  }
  if (plainStart && $isParagraphNode(block)) {
    let m: RegExpMatchArray | null
    if ((m = before.match(/^(#{1,3}) $/))) return turn($createHeadingNode(`h${m[1].length as 1 | 2 | 3}`))
    if ((m = before.match(/^([-*]) $/))) return turn($createItemNode("bullet", 0, m[1]))
    if ((m = before.match(/^(\d{1,3})([.)]) $/))) return turn($createItemNode("number", 0, m[2], parseInt(m[1], 10)))
    if ((m = before.match(/^\[([ xX]?)\] $/))) return turn($createItemNode("check", 0, "-", 1, /x/i.test(m[1])))
    if (before === "> ") return turn($createQuoteNode())
    if (text === "```" && offset === 3) {
      const code = $createCodeBlockNode()
      block.replace(code)
      code.select()
      return true
    }
    if (text === "---" && offset === 3) {
      const hr = $createDividerNode()
      block.insertBefore(hr)
      block.clear()
      block.select()
      return true
    }
  }
  // "- " then "[ ] ": a checklist item; "[x] " in one ticks it
  if (plainStart && $isItemNode(block) && block.getKind() !== "number") {
    const m = before.match(/^\[([ xX]?)\] $/)
    if (m) {
      $selectIn(block, 0, offset).removeText()
      block.setKind("check").setChecked(/x/i.test(m[1]))
      return true
    }
  }
  const node = c.sel.focus.getNode()
  if ($isTextNode(node) && !node.hasFormat("code") && !$isLinkNode(node.getParent())) {
    // "\#word": a # that is only text (lib/rawHash.ts)
    if (/\\#[\p{L}\p{N}_]$/u.test(before)) {
      $selectIn(block, offset - 3, offset - 1).insertText(`#${RAW}`)
      $selectIn(block, offset)
      return true
    }
  }
  if (MARKERS.includes(before.slice(-1))) return $rereadBlock(block, true)
  return false
}

// ---- Enter, Backspace, Tab ----
/** Enter (a new line). True = done here; false = the editor's own new paragraph / next list item */
export function $newLine(): boolean {
  const c = $caret()
  if (!c) return false
  const { sel, block } = c
  if ($isCodeBlockNode(block)) {
    const text = block.getTextContent()
    if (sel.isCollapsed() && c.offset === text.length && text.endsWith("\n\n")) { // two empty lines at its end: out of the block
      const kids = block.getChildren()
      kids.slice(-2).forEach((k) => $isLineBreakNode(k) && k.remove())
      const p = $createParagraphNode()
      block.insertAfter(p)
      p.select()
      return true
    }
    sel.insertLineBreak()
    return true
  }
  if (!sel.isCollapsed()) return false
  const empty = !block.getTextContent().trim()
  if ($isItemNode(block) && empty) { // an empty item ends the list, or steps out one level
    if (block.getDepth() > 0) block.setDepth(block.getDepth() - 1)
    else $toParagraph(block).selectStart()
    return true
  }
  if (($isQuoteNode(block) || $isHeadingNode(block)) && empty) { $toParagraph(block).selectStart(); return true }
  if ($isQuoteNode(block)) { // a quote goes on line after line
    const next = sel.insertParagraph()
    if (next && !$isQuoteNode(next)) $retype(next, $createQuoteNode()).selectStart()
    return true
  }
  return false
}

/** Backspace at the very start of a title, quote, list item or code block: a plain line again. True = done */
export function $backspaceAtStart(): boolean {
  const c = $caret()
  if (!c || !c.sel.isCollapsed() || c.offset !== 0) return false
  const { block } = c
  if ($isCodeBlockNode(block)) { block.collapseAtStart(); return true }
  if (!$isItemNode(block) && !$isHeadingNode(block) && !$isQuoteNode(block)) return false
  $toParagraph(block).selectStart()
  return true
}

/** everything is selected and is taken away (Backspace, Delete, cut): one empty plain line is left, not an empty title
 *  or list item of the first line's kind. True = done */
export function $removeAll(): boolean {
  const sel = $getSelection()
  if (!$isRangeSelection(sel) || sel.isCollapsed()) return false
  const root = $getRoot()
  const [a, b] = $ends(sel)
  const edge = (p: PointType, end: boolean) => {
    const n = p.getNode()
    if (n.is(root)) return p.offset === (end ? root.getChildrenSize() : 0)
    const top = $topBlock(n)
    if (!top || !top.is(end ? root.getLastChild() : root.getFirstChild())) return false
    return $isElementNode(top) && $offsetIn(top, p) === (end ? top.getTextContentSize() : 0)
  }
  if (!edge(a, false) || !edge(b, true)) return false
  root.clear()
  const p = $createParagraphNode()
  root.append(p)
  const now = p.select()
  now.setFormat(0) // not the bold of the words that are gone
  now.setStyle("")
  return true
}

/** the list item above (empty lines between do not end a list) */
function $itemAbove(n: LexicalNode): ItemNode | null {
  for (let p = n.getPreviousSibling(); p; p = p.getPreviousSibling()) {
    if ($isItemNode(p)) return p
    if (!$isParagraphNode(p) || p.getTextContent().trim()) return null
  }
  return null
}

/** Tab / Shift+Tab in a list: one level in or out (two levels at most), the items under it come along. True = in a list */
export function $indent(out: boolean): boolean {
  const items = $selectedBlocks().filter($isItemNode)
  if (!items.length) return false
  const moved = new Set<string>()
  for (const it of items) {
    if (moved.has(it.getKey())) continue
    const d = it.getDepth()
    const above = $itemAbove(it)
    const to = out ? d - 1 : above ? Math.min(2, d + 1, above.getDepth() + 1) : d
    if (to < 0 || to === d) continue
    // what hangs under it
    const under: ItemNode[] = []
    for (let n = it.getNextSibling(); $isItemNode(n) && n.getDepth() > d; n = n.getNextSibling()) under.push(n)
    it.setDepth(to)
    for (const u of under) { u.setDepth(u.getDepth() + to - d); moved.add(u.getKey()) }
  }
  return true
}

// ---- paste and copy ----
/** Markdown into the text at the cursor: words go into the line, blocks (a list, a title…) on lines of their own */
export function $insertMarkdown(md: string): void {
  let c = $caret()
  if (!c) return
  const doc = mdToDoc(md)
  if (doc.length === 1 && doc[0].k === "p") {
    const nodes = $inline(doc[0].runs)
    if (nodes.length) c.sel.insertNodes(nodes)
    else if (!c.sel.isCollapsed()) c.sel.removeText()
    const now = $caret()
    if (now) $rereadBlock(now.block)
    return
  }
  if (!c.sel.isCollapsed()) { c.sel.removeText(); c = $caret()! }
  if (c.block.getTextContent().slice(0, c.offset).trim()) { c.sel.insertParagraph(); c = $caret()! }
  const rest = c.block
  const nodes = $blocks(doc)
  nodes.forEach((n) => rest.insertBefore(n))
  if (!rest.getTextContent().trim()) rest.remove()
  const last = nodes[nodes.length - 1]
  if ($isElementNode(last)) last.selectEnd()
  else last.selectNext()
}

type Clip = { getData(type: string): string; types: readonly string[] | ArrayLike<string> }

/** paste: a URL over selected words = a link; rich text with real structure = its Markdown; else the plain text, read
 *  as Markdown. A pasted # stays text, it never makes a tag (lib/rawHash.ts). In code: the text as it is */
export function $paste(d: Clip): void {
  const c = $caret()
  if (!c) return
  const { sel, block } = c
  const words = d.getData("text/plain").replace(/\r\n?/g, "\n")
  if ($isCodeBlockNode(block)) { sel.insertRawText(words); return }
  const [a, b] = $ends(sel)
  const oneLine = block.is($topBlock(a.getNode())) && block.is($topBlock(b.getNode()))
  const node = a.getNode()
  const inCode = $isTextNode(node) && node.hasFormat("code")
  const picked = sel.getTextContent(), url = words.trim()
  if (oneLine && !inCode && picked.trim() && !/[\n\[\]]/.test(picked) && !/^https?:\/\//i.test(picked.trim()) && isUrl(url)) {
    $toggleLink(url.replace(/\(/g, "%28").replace(/\)/g, "%29"))
    const now = $getSelection()
    if ($isRangeSelection(now)) { const end = $ends(now)[1]; now.anchor.set(end.key, end.offset, end.type); now.focus.set(end.key, end.offset, end.type) }
    return
  }
  if (inCode) { // into `code`: as it is, on its one line
    if (words) { sel.setFormat(node.getFormat()); sel.insertText(words.replace(/\n+/g, " ")) }
    return
  }
  let md = words
  if (!Array.from(d.types).some((t) => /vscode|jetbrains/i.test(t))) {
    const html = htmlToMd(d.getData("text/html"))
    if (html && html !== words.trim()) md = html
  }
  if (!md) return
  if (md.includes("#") && oneLine) {
    const text = block.getTextContent(), at = $offsetIn(block, a), end = $offsetIn(block, b)
    md = pasteRaw(text, { from: at, to: end, insert: md, start: 0, end: 0 }).insert
  } else if (md.includes("#")) md = pasteRaw("", { from: 0, to: 0, insert: md, start: 0, end: 0 }).insert
  $insertMarkdown(md)
}

const clip = (runs: Run[], from: number, to: number): Run[] => {
  const out: Run[] = []
  let at = 0
  for (const r of runs) {
    const a = Math.max(from, at), z = Math.min(to, at + r.text.length)
    if (z > a) out.push({ ...r, text: r.text.slice(a - at, z - at) })
    at += r.text.length
  }
  return out
}

/** the selection as Markdown: whole lines with their markers, a part of a line as its words */
export function $selectionMarkdown(): string {
  const sel = $getSelection()
  const blocks = $selectedBlocks()
  if (!blocks.length || !sel) return ""
  if (!$isRangeSelection(sel)) return docToMd(blocks.flatMap($lines))
  const [a, b] = $ends(sel)
  const lines: Line[] = []
  blocks.forEach((n, i) => {
    if (!$isElementNode(n)) { lines.push(...$lines(n)); return }
    const size = n.getTextContentSize()
    const from = i === 0 ? $offsetIn(n, a) : 0, to = i === blocks.length - 1 ? $offsetIn(n, b) : size
    if (from === 0 && to === size) { lines.push(...$lines(n)); return }
    if ($isCodeBlockNode(n)) { lines.push(...n.getTextContent().slice(from, to).split("\n").map((t): Line => ({ k: "p", runs: t ? [{ text: t }] : [] }))); return }
    const runs = clip($runs(n), from, to)
    const whole = $lines(n)[0]
    // down to the middle of a later line: that line keeps its marker; a part of the first line is its words alone
    lines.push(from === 0 && i > 0 && "runs" in whole ? { ...whole, runs } : { k: "p", runs })
  })
  return docToMd(lines)
}

/** copy / cut: the Markdown without the invisible marks; pasted back here, tags stay tags */
export function $copy(set: (text: string) => void, cut: boolean): boolean {
  const sel = $getSelection()
  if (!sel || ($isRangeSelection(sel) && sel.isCollapsed())) return false
  const md = $selectionMarkdown()
  rememberCopy(md)
  set(unmark(md))
  if (cut) {
    if ($removeAll()) return true
    if ($isRangeSelection(sel)) sel.removeText()
    else if ($isNodeSelection(sel)) sel.getNodes().forEach((n) => n.remove())
  }
  return true
}

/** select a divider as a whole (a click on it) */
export function $selectNode(n: LexicalNode): void {
  const s = $createNodeSelection()
  s.add(n.getKey())
  $setSelection(s)
}

/** a "/" command chosen: the "/word" (`n` characters before the cursor) goes and the format is put there */
export function $slash(kind: SlashKind, n: number): void {
  if (n > 0) $replaceAround(n, 0, "")
  if (kind === "bold" || kind === "italic") $formatWords(kind)
  else if (kind === "link") $link()
  else $applyBlock(kind)
}

/** is there nothing at all in the box (one empty plain line)? */
export function $isBlank(): boolean {
  const root = $getRoot()
  const only = root.getFirstChild()
  return root.getChildrenSize() <= 1 && (!only || ($isParagraphNode(only) && only.getChildrenSize() === 0))
}
