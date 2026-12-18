/**
 * The rich writing box's editor state (Lexical): its own kinds of line, and Markdown ↔ state through lib/richDoc.ts.
 * One line of the note = one block at the top of the editor: a paragraph, a title, a quote, a list item (flat: its
 * level is a number, as lib/rich.ts reads lists), a code block or a divider. #tags and bare addresses are text nodes
 * of their own kind, kept in step with the words by rich.ts's own rules.
 * Only the web's rich box (ui/RichField.web.tsx) and the tests load this: never import it from code the apps bundle.
 */
import { $createLinkNode, $isLinkNode, LinkNode } from "@lexical/link"
import { $createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode, HeadingNode, QuoteNode } from "@lexical/rich-text"
import {
  $applyNodeReplacement, $createLineBreakNode, $createParagraphNode, $createTextNode, $getRoot, $getSelection, $isElementNode, $isLineBreakNode,
  $isRangeSelection, $isRootOrShadowRoot, $isTextNode, DecoratorNode, ElementNode, RootNode, TextNode,
  type EditorConfig, type Klass, type LexicalEditor, type LexicalNode, type NodeKey, type RangeSelection, type SerializedElementNode,
  type SerializedLexicalNode, type SerializedTextNode,
} from "lexical"
import { docToMd, marksIn, mdToDoc, type ItemKind, type Line, type Run } from "./richDoc"

// ---- a list item ----
type SerializedItem = SerializedElementNode & { kind: ItemKind; depth: number; mark: string; n: number; checked: boolean }

export class ItemNode extends ElementNode {
  __kind: ItemKind
  __depth: number
  __mark: string
  __n: number
  __checked: boolean
  static getType() { return "orbit-item" }
  static clone(n: ItemNode) { return new ItemNode(n.__kind, n.__depth, n.__mark, n.__n, n.__checked, n.__key) }
  constructor(kind: ItemKind = "bullet", depth = 0, mark = kind === "number" ? "." : "-", n = 1, checked = false, key?: NodeKey) {
    super(key)
    this.__kind = kind
    this.__depth = depth
    this.__mark = mark
    this.__n = n
    this.__checked = checked
  }
  static importJSON(j: SerializedItem) { return $createItemNode(j.kind, j.depth, j.mark, j.n, j.checked).updateFromJSON(j) }
  exportJSON(): SerializedItem { return { ...super.exportJSON(), kind: this.__kind, depth: this.__depth, mark: this.__mark, n: this.__n, checked: this.__checked } }
  getKind() { return this.getLatest().__kind }
  getDepth() { return this.getLatest().__depth }
  getMark() { return this.getLatest().__mark }
  getN() { return this.getLatest().__n }
  getChecked() { return this.getLatest().__checked }
  setKind(kind: ItemKind, mark = kind === "number" ? "." : "-") {
    const w = this.getWritable()
    w.__kind = kind
    if (kind === "number" ? !/^[.)]$/.test(w.__mark) : !/^[-*•]$/.test(w.__mark)) w.__mark = mark
    return w
  }
  setDepth(d: number) { const w = this.getWritable(); w.__depth = Math.max(0, Math.min(2, d)); return w }
  setN(n: number) { const w = this.getWritable(); w.__n = n; return w }
  setChecked(c: boolean) { const w = this.getWritable(); w.__checked = c; return w }
  createDOM(): HTMLElement {
    const el = document.createElement("div")
    el.className = "ob-li"
    el.setAttribute("role", "listitem")
    this.paint(el)
    return el
  }
  updateDOM(_prev: this, el: HTMLElement): boolean { this.paint(el); return false }
  private paint(el: HTMLElement) {
    el.dataset.kind = this.__kind
    if (this.__kind === "check") el.dataset.checked = this.__checked ? "1" : "0"
    else delete el.dataset.checked
  }
  /** Enter: the next item (the editor ends the list itself on an empty one) */
  insertNewAfter(_: RangeSelection, restore = true): ItemNode {
    const next = $createItemNode(this.__kind, this.__depth, this.__mark, this.__n + 1, false)
    this.insertAfter(next, restore)
    return next
  }
  /** Backspace at its start: a plain line again */
  collapseAtStart(): true {
    const p = $createParagraphNode()
    this.getChildren().forEach((c) => p.append(c))
    this.replace(p)
    return true
  }
  canIndent(): false { return false }
}
export const $createItemNode = (kind: ItemKind = "bullet", depth = 0, mark?: string, n = 1, checked = false) => $applyNodeReplacement(new ItemNode(kind, depth, mark, n, checked))
export const $isItemNode = (n: LexicalNode | null | undefined): n is ItemNode => n instanceof ItemNode

// ---- a code block: text and line breaks, nothing in it is read as Markdown ----
type SerializedCode = SerializedElementNode & { open: string; close: string }

export class CodeBlockNode extends ElementNode {
  __open: string
  __close: string
  static getType() { return "orbit-code" }
  static clone(n: CodeBlockNode) { return new CodeBlockNode(n.__open, n.__close, n.__key) }
  constructor(open = "```", close = "```", key?: NodeKey) {
    super(key)
    this.__open = open
    this.__close = close
  }
  static importJSON(j: SerializedCode) { return $createCodeBlockNode(j.open, j.close).updateFromJSON(j) }
  exportJSON(): SerializedCode { return { ...super.exportJSON(), open: this.__open, close: this.__close } }
  getFence(): [string, string] { const l = this.getLatest(); return [l.__open, l.__close] }
  createDOM(): HTMLElement {
    const el = document.createElement("pre")
    el.className = "ob-code"
    el.setAttribute("spellcheck", "false")
    return el
  }
  updateDOM(): false { return false }
  /** Backspace at its start: its lines as plain ones */
  collapseAtStart(): true {
    const rows = this.getTextContent().split("\n")
    const ps = rows.map((r) => { const p = $createParagraphNode(); if (r) p.append($createTextNode(r)); return p })
    ps.forEach((p, i) => (i ? ps[i - 1].insertAfter(p) : this.replace(p)))
    ps[0].selectStart()
    return true
  }
  canIndent(): false { return false }
}
export const $createCodeBlockNode = (open?: string, close?: string) => $applyNodeReplacement(new CodeBlockNode(open, close))
export const $isCodeBlockNode = (n: LexicalNode | null | undefined): n is CodeBlockNode => n instanceof CodeBlockNode
/** its text as nodes: a text node for each line, line breaks between */
export function $codeText(text: string): LexicalNode[] {
  const out: LexicalNode[] = []
  text.split("\n").forEach((r, i) => {
    if (i) out.push($createLineBreakNode())
    if (r) out.push($createTextNode(r))
  })
  return out
}

// ---- a divider ----
type SerializedDivider = SerializedLexicalNode & { src: string }

export class DividerNode extends DecoratorNode<null> {
  __src: string
  static getType() { return "orbit-hr" }
  static clone(n: DividerNode) { return new DividerNode(n.__src, n.__key) }
  constructor(src = "---", key?: NodeKey) {
    super(key)
    this.__src = src
  }
  static importJSON(j: SerializedDivider) { return $createDividerNode(j.src) }
  exportJSON(): SerializedDivider { return { ...super.exportJSON(), src: this.__src } }
  getSrc() { return this.getLatest().__src }
  getTextContent() { return "" }
  createDOM(): HTMLElement {
    const el = document.createElement("div")
    el.className = "ob-hr"
    el.setAttribute("role", "separator")
    return el
  }
  updateDOM(): false { return false }
  isInline(): false { return false }
  decorate(): null { return null }
}
export const $createDividerNode = (src?: string) => $applyNodeReplacement(new DividerNode(src))
export const $isDividerNode = (n: LexicalNode | null | undefined): n is DividerNode => n instanceof DividerNode

// ---- #tags and bare addresses: text of their own kind ----
export class TagNode extends TextNode {
  static getType() { return "orbit-tag" }
  static clone(n: TagNode) { return new TagNode(n.__text, n.__key) }
  static importJSON(j: SerializedTextNode) { return $createTagNode(j.text ?? "").updateFromJSON(j) }
  createDOM(config: EditorConfig): HTMLElement {
    const el = super.createDOM(config)
    el.classList.add("ob-tag")
    el.dataset.tag = this.__text.slice(1).toLowerCase()
    return el
  }
  updateDOM(prev: this, el: HTMLElement, config: EditorConfig): boolean {
    const again = super.updateDOM(prev, el, config)
    el.dataset.tag = this.__text.slice(1).toLowerCase()
    return again
  }
  canInsertTextBefore(): boolean { return false }
  isTextEntity(): true { return true }
}
export const $createTagNode = (text: string) => $applyNodeReplacement(new TagNode(text))

export class UrlNode extends TextNode {
  static getType() { return "orbit-url" }
  static clone(n: UrlNode) { return new UrlNode(n.__text, n.__key) }
  static importJSON(j: SerializedTextNode) { return $createUrlNode(j.text ?? "").updateFromJSON(j) }
  createDOM(config: EditorConfig): HTMLElement {
    const el = super.createDOM(config)
    el.classList.add("ob-url")
    return el
  }
  canInsertTextBefore(): boolean { return false }
  isTextEntity(): true { return true }
}
export const $createUrlNode = (text: string) => $applyNodeReplacement(new UrlNode(text))

export const NODES: Klass<LexicalNode>[] = [HeadingNode, QuoteNode, LinkNode, ItemNode, CodeBlockNode, DividerNode, TagNode, UrlNode]

// ---- lines ↔ nodes ----
const FORMATS = [["b", "bold"], ["i", "italic"], ["s", "strikethrough"], ["code", "code"]] as const

function $text(r: Run): TextNode {
  const t = $createTextNode(r.text)
  for (const [k, f] of FORMATS) if (r[k]) t.toggleFormat(f)
  return t
}

/** runs as the nodes of one line */
export function $inline(runs: readonly Run[]): LexicalNode[] {
  const out: LexicalNode[] = []
  let link: LinkNode | null = null, url: string | undefined
  for (const r of runs) {
    if (!r.text) continue
    if (r.url === undefined) { link = null; out.push($text(r)); continue }
    if (!link || url !== r.url) { link = $createLinkNode(r.url); url = r.url; out.push(link) }
    link.append($text(r))
  }
  return out
}

/** the words of one line as runs; a line break is "\n" */
export function $runs(el: ElementNode): Run[] {
  const out: Run[] = []
  const add = (r: Run) => {
    const last = out[out.length - 1]
    if (last && last.b === r.b && last.i === r.i && last.s === r.s && last.code === r.code && last.url === r.url) last.text += r.text
    else out.push(r)
  }
  const walk = (n: LexicalNode, url?: string) => {
    if ($isTextNode(n)) {
      const r: Run = { text: n.getTextContent() }
      if (!r.text) return
      for (const [k, f] of FORMATS) if (n.hasFormat(f)) r[k] = true
      if (url !== undefined) r.url = url
      add(r)
    } else if ($isLineBreakNode(n)) add({ text: "\n" })
    else if ($isLinkNode(n)) n.getChildren().forEach((c) => walk(c, n.getURL()))
    else if ($isElementNode(n)) n.getChildren().forEach((c) => walk(c, url))
    else { const t = n.getTextContent(); if (t) add({ text: t }) }
  }
  el.getChildren().forEach((c) => walk(c))
  return out
}

function $block(l: Line): LexicalNode {
  switch (l.k) {
    case "p": return $createParagraphNode().append(...$inline(l.runs))
    case "h": return $createHeadingNode(`h${l.level}`).append(...$inline(l.runs))
    case "quote": return $createQuoteNode().append(...$inline(l.runs))
    case "li": return $createItemNode(l.kind, l.depth, l.mark, l.n, l.checked).append(...$inline(l.runs))
    case "code": return $createCodeBlockNode(l.open, l.close).append(...$codeText(l.rows.join("\n")))
    case "hr": return $createDividerNode(l.src)
  }
}
export const $blocks = (doc: readonly Line[]) => doc.map($block)

/** split runs at their line breaks */
function rows(runs: Run[]): Run[][] {
  const out: Run[][] = [[]]
  for (const r of runs) {
    r.text.split("\n").forEach((t, i) => {
      if (i) out.push([])
      if (t) out[out.length - 1].push({ ...r, text: t })
    })
  }
  return out
}
const oneRow = (runs: Run[]) => runs.map((r) => (r.text.includes("\n") ? { ...r, text: r.text.replace(/\n/g, " ") } : r))

/** the line(s) one block of the editor stands for */
export function $lines(n: LexicalNode): Line[] {
  if ($isItemNode(n)) return [{ k: "li", kind: n.getKind(), depth: n.getDepth(), mark: n.getMark(), n: n.getN(), checked: n.getChecked(), runs: oneRow($runs(n)) }]
  if ($isHeadingNode(n)) return [{ k: "h", level: Math.min(3, Number(n.getTag().slice(1))) as 1 | 2 | 3, runs: oneRow($runs(n)) }]
  if ($isQuoteNode(n)) return rows($runs(n)).map((runs) => ({ k: "quote", runs }))
  if ($isCodeBlockNode(n)) { const t = n.getTextContent(), [open, close] = n.getFence(); return [{ k: "code", open, rows: t ? t.split("\n") : [], close }] }
  if ($isDividerNode(n)) return [{ k: "hr", src: n.getSrc() }]
  if ($isElementNode(n)) return rows($runs(n)).map((runs) => ({ k: "p", runs }))
  const t = n.getTextContent()
  return [{ k: "p", runs: t ? [{ text: t }] : [] }]
}

/** the editor's blocks as lines (a block is nearly always one line) */
export function $getDoc(): Line[] {
  return $getRoot().getChildren().flatMap($lines)
}
export function $setDoc(doc: readonly Line[]): void {
  const root = $getRoot()
  root.clear()
  root.append(...$blocks(doc.length ? doc : [{ k: "p", runs: [] }]))
}

/** the editor's state as the note's Markdown */
export const $toMarkdown = () => docToMd($getDoc())
/** the note's Markdown into the editor (in place of what is there) */
export const $fromMarkdown = (md: string) => $setDoc(mdToDoc(md))

// ---- keeping #tags and addresses marked ----
/** a line that holds words (not code, not a divider) at the top of the editor */
export const $isWordsBlock = (n: LexicalNode | null | undefined): n is ElementNode => $isElementNode(n) && !n.isInline() && !$isCodeBlockNode(n) && $isRootOrShadowRoot(n.getParent())

/** put `next` in the place of text node `node` (same words), the cursor staying where it is */
function $swap(node: TextNode, next: TextNode): TextNode {
  next.setFormat(node.getFormat()).setStyle(node.getStyle())
  const sel = $getSelection()
  const points = $isRangeSelection(sel) ? [sel.anchor, sel.focus].filter((p) => p.type === "text" && p.key === node.getKey()).map((p) => [p, p.offset] as const) : []
  node.replace(next)
  for (const [p, offset] of points) p.set(next.getKey(), offset, "text")
  return next
}

/** make the #tags and bare addresses of one line the nodes they should be (and plain text what no longer is one).
 *  A mark that lies across two text nodes waits for the editor to join them (it runs this again) */
export function $fixMarks(block: ElementNode): void {
  const want = marksIn($runs(block))
  let at = 0
  for (const c of block.getChildren()) {
    const size = c.getTextContentSize(), from = at
    at += size
    if (!$isTextNode(c)) continue
    const isTag = c instanceof TagNode, isUrl = c instanceof UrlNode
    const mine = want.filter((w) => w.start < from + size && w.end > from)
    if (isTag || isUrl) {
      const ok = mine.length === 1 && mine[0].start === from && mine[0].end === from + size && (mine[0].kind === "tag") === isTag
      if (!ok) $swap(c, $createTextNode(c.getTextContent()))
      continue
    }
    if (c.getType() !== "text") continue
    const inside = mine.filter((w) => w.start >= from && w.end <= from + size)
    if (!inside.length) continue
    const parts = c.splitText(...inside.flatMap((w) => [w.start - from, w.end - from]))
    let p = from
    for (const part of parts) {
      const w = inside.find((x) => x.start === p && x.end === p + part.getTextContentSize())
      p += part.getTextContentSize()
      if (w) $swap(part, w.kind === "tag" ? $createTagNode(part.getTextContent()) : $createUrlNode(part.getTextContent()))
    }
  }
}

/** numbered items of one list count on from the first (which keeps the number it was given) */
export function $renumber(item: ItemNode): void {
  const inList = (n: LexicalNode | null): boolean => $isItemNode(n) || ($isElementNode(n) && !n.isInline() && n.getType() === "paragraph" && !n.getTextContent().trim())
  let first: LexicalNode = item
  for (let p = first.getPreviousSibling(); inList(p); p = p!.getPreviousSibling()) first = p!
  const last: (number | undefined)[] = []
  for (let n: LexicalNode | null = first; inList(n); n = n!.getNextSibling()) {
    if (!$isItemNode(n)) continue
    const d = n.getDepth()
    last.length = Math.min(last.length, d + 1)
    if (n.getKind() !== "number") { last[d] = undefined; continue }
    const prev = last[d], want = prev === undefined ? n.getN() : prev + 1
    if (n.getN() !== want) n.setN(want)
    last[d] = want
  }
}

/** the rules that hold whatever is done to the state: marks follow the words, lists count, the editor is never empty.
 *  `quiet()` = a note is being put in as it is (its numbers stay as written) */
export function registerRules(editor: LexicalEditor, quiet: () => boolean = () => false): () => void {
  const marks = (n: TextNode) => {
    if (editor.isComposing()) return // an IME owns the text node for now
    const block = n.getParent()
    if ($isWordsBlock(block)) $fixMarks(block)
  }
  const off = [
    editor.registerNodeTransform(TextNode, marks),
    editor.registerNodeTransform(TagNode, marks),
    editor.registerNodeTransform(UrlNode, marks),
    editor.registerNodeTransform(ItemNode, (n) => { if (!quiet()) $renumber(n) }),
    editor.registerNodeTransform(RootNode, (root) => { if (!root.getChildrenSize()) root.append($createParagraphNode()) }),
  ]
  return () => off.forEach((f) => f())
}
