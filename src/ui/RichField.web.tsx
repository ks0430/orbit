/**
 * The rich writing box (web, behind the "richEditor" switch; loaded only then, as its own chunk): Markdown typed in it
 * turns into the format at once, as in Notion. A Lexical editor on a plain contenteditable; the app still gives and
 * gets the note's Markdown (lib/richState.ts ↔ lib/richDoc.ts), read by lib/rich.ts's own rules, and what the editor
 * does is in lib/richEdit.ts. Here: the element, its look (the same as a sent note, ui/RichText.tsx) and the wiring.
 */
import { createEmptyHistoryState, registerHistory } from "@lexical/history"
import { registerRichText } from "@lexical/rich-text"
import {
  $getNearestNodeFromDOMNode, $getNodeByKey, $getRoot, $getSelection, $isElementNode, $isNodeSelection, $isRangeSelection, $setSelection, CLEAR_HISTORY_COMMAND, COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH, COPY_COMMAND, createEditor, CUT_COMMAND, DELETE_CHARACTER_COMMAND, DELETE_LINE_COMMAND, DELETE_WORD_COMMAND, DROP_COMMAND, FORMAT_ELEMENT_COMMAND, FORMAT_TEXT_COMMAND, HISTORY_MERGE_TAG,
  INDENT_CONTENT_COMMAND, INSERT_LINE_BREAK_COMMAND, INSERT_PARAGRAPH_COMMAND, KEY_DOWN_COMMAND, KEY_ESCAPE_COMMAND, KEY_TAB_COMMAND, mergeRegister,
  OUTDENT_CONTENT_COMMAND, PASTE_COMMAND, type LexicalEditor,
} from "lexical"
import { createElement, forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { parseRich } from "../lib/rich"
import { docToMd, flow, type Line } from "../lib/richDoc"
import { $applyBlock, $backspaceAtStart, $caret, $caretInfo, $copy, $formatWords, $indent, $isBlank, $link, $newLine, $paste, $removeAll, $replaceAround, $rereadLine, $selectNode, $shortcut, $slash, $wantsShortcut } from "../lib/richEdit"
import { $fromMarkdown, $isCodeBlockNode, $isDividerNode, $isItemNode, $lines, $toMarkdown, NODES, registerRules } from "../lib/richState"
import { alpha, CARET, chipOn, linkOn, mix, onFill, type Classic, type Tone } from "../lib/themes"
import type { RichFieldHandle, RichFieldProps } from "./RichField.types"
import { isLabel, space, spaceClassic } from "./RichText"
import { WORDS_FONT } from "./theme"

const SIZE = 15, LINE = 22
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
/** a note put into the box as it is (not something the writer did) */
const LOAD = "orbit-load"
/** an update the typing shortcuts made themselves */
const SHORTCUT = "orbit-shortcut"

const THEME = {
  paragraph: "ob-p", quote: "ob-q", link: "ob-a",
  heading: { h1: "ob-h ob-h1", h2: "ob-h ob-h2", h3: "ob-h ob-h3" },
  text: { bold: "ob-b", italic: "ob-i", strikethrough: "ob-s", code: "ob-c" },
}

/** the look of the words in the box: the same as RichText draws a sent note */
const CSS = `
.ob-rich{box-sizing:border-box;outline:none;min-height:${LINE}px;max-height:var(--ob-max);overflow-y:auto;overflow-x:hidden;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;
  font-family:var(--words, ${WORDS_FONT.plain});font-size:${SIZE}px;line-height:${LINE}px;font-weight:var(--ob-weight);color:var(--ob-ink);caret-color:${CARET};cursor:text;-webkit-font-smoothing:antialiased;tab-size:4}
.ob-rich *{box-sizing:border-box}
.ob-rich p,.ob-rich h1,.ob-rich h2,.ob-rich h3,.ob-rich blockquote,.ob-rich pre,.ob-rich .ob-li{margin:0;padding:0;font:inherit;position:relative}
.ob-rich .ob-h{font-weight:600;line-height:var(--ob-hline)}
.ob-rich .ob-h1{font-size:var(--ob-h1)}.ob-rich .ob-h2{font-size:var(--ob-h2)}.ob-rich .ob-h3{font-size:var(--ob-h3)}
.ob-rich .ob-q{border-left:2px solid var(--ob-bar);padding-left:11px;color:var(--ob-sub)}
.ob-rich .ob-code{font-family:${MONO};font-size:${SIZE - 2.5}px;line-height:${((SIZE - 2.5) * 1.55).toFixed(2)}px;border-radius:10px;padding:8px 11px;background:var(--ob-code);font-weight:400}
.ob-rich .ob-hr{height:1px;margin:3px 0;background:var(--ob-hair);border-radius:1px}
.ob-rich .ob-hr.ob-on{box-shadow:0 0 0 2px ${alpha(CARET, 0.45)}}
.ob-rich .ob-li{padding-left:calc(var(--l, 0px) + var(--w, ${SIZE + 2}px))}
.ob-rich .ob-li::before{content:attr(data-marker);position:absolute;top:0;left:var(--l, 0px);width:var(--w, ${SIZE + 2}px);color:var(--ob-sub);font-weight:var(--ob-weight);font-variant-numeric:tabular-nums;white-space:nowrap;user-select:none;-webkit-user-select:none}
.ob-rich .ob-li[data-kind=bullet]::before{font-family:Inter, system-ui, sans-serif;font-weight:400;padding-left:1px}
.ob-rich .ob-li[data-kind=bullet][data-deep]::before{opacity:.5}
.ob-rich .ob-li[data-kind=check]::before{content:"";top:${((LINE - 14) / 2 + SIZE * 0.06).toFixed(1)}px;width:14px;height:14px;box-sizing:border-box;border-radius:4.5px;border:1.2px solid var(--ob-box);cursor:pointer}
.ob-rich .ob-li[data-checked="1"]::before{border:0;background:var(--ob-sub) var(--ob-tick) center/11px 11px no-repeat}
.ob-rich .ob-li[data-checked="1"]{color:var(--ob-ticked)}
.ob-rich strong,.ob-rich .ob-b{font-weight:600}
.ob-rich .ob-h strong,.ob-rich .ob-h .ob-b{font-weight:inherit}
.ob-rich em,.ob-rich .ob-i{font-style:italic}
.ob-rich .ob-s{text-decoration:line-through;text-decoration-color:var(--ob-sub)}
.ob-rich code,.ob-rich .ob-c{font-family:${MONO};font-size:${SIZE - 1.5}px;background:var(--ob-code);border-radius:5px;padding:1px 4px}
.ob-rich .ob-code code,.ob-rich .ob-code .ob-c{font-size:inherit;background:none;padding:0}
.ob-rich .ob-a,.ob-rich .ob-url{color:var(--ob-link);text-decoration:underline;text-decoration-color:var(--ob-linkline);text-underline-offset:3px;cursor:text}
.ob-rich .ob-tag{font-weight:500;font-size:var(--ob-tagsize);color:var(--ob-tagtext);background:var(--ob-tagfill);border-radius:var(--ob-taground);padding:var(--ob-tagpad);box-shadow:var(--ob-tagshadow)}
.ob-rich ::selection{background:rgba(62,107,255,.24)}
.ob-ph{position:absolute;left:0;right:0;top:0;pointer-events:none;user-select:none;-webkit-user-select:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  font-family:var(--words, ${WORDS_FONT.plain});font-size:${SIZE}px;line-height:${LINE}px;font-weight:var(--ob-weight);-webkit-font-smoothing:antialiased}
`

/** the box's colours and sizes as CSS variables: the theme's, as RichText uses them */
function vars(on: Tone, classic: Classic | null, weight: number, maxHeight: number): CSSProperties {
  const link = linkOn(on), chip = chipOn(undefined, on)
  const title = (level: number) => (classic ? SIZE + 3 - level : SIZE + 1 + (3 - level) * 1.5)
  const tick = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M5 12.5l4.5 4.5L19 7.5' stroke='${on.bg}' stroke-width='3' fill='none' stroke-linecap='round' stroke-linejoin='round'/></svg>`
  // a #tag: RichText's chip in a sentence (Classic: the white or soft grey pill, smoky on a dark panel)
  const tint = onFill(classic, on), plain = !!classic && !on.dark && !tint
  const tag = classic && tint ? { size: Math.max(11, SIZE - 4), text: chip.text, fill: chip.fill, round: "14px", pad: "2.5px 9px", shadow: "none" }
    : classic ? { size: Math.max(11, SIZE - 4), text: plain ? "#1C1F24" : "#D6DAE0", fill: !plain ? "rgba(255,255,255,0.12)" : classic.flat ? "#F0F1F3" : "#FFFFFF", round: "14px", pad: "2.5px 9px", shadow: plain && !classic.flat ? "0px 1px 5px rgba(28,31,36,0.10)" : "none" }
    : { size: SIZE - 2, text: chip.text, fill: chip.fill, round: "99px", pad: "1.5px 7px", shadow: "none" }
  return {
    "--ob-max": `${maxHeight}px`, "--ob-weight": weight, "--ob-ink": on.ink, "--ob-sub": on.sub, "--ob-hair": on.hair, "--ob-code": on.code,
    "--ob-bar": classic ? on.hair : on.ring, "--ob-box": mix(on.ink, on.bg, 0.5), "--ob-ticked": plain ? "#7B828E" : on.sub,
    "--ob-tick": `url("data:image/svg+xml,${encodeURIComponent(tick)}")`, "--ob-link": link, "--ob-linkline": alpha(link, 0.4),
    "--ob-h1": `${title(1)}px`, "--ob-h2": `${title(2)}px`, "--ob-h3": `${title(3)}px`, "--ob-hline": `${classic ? LINE : LINE + 2}px`,
    "--ob-tagsize": `${tag.size}px`, "--ob-tagtext": tag.text, "--ob-tagfill": tag.fill, "--ob-taground": tag.round, "--ob-tagpad": tag.pad, "--ob-tagshadow": tag.shadow,
  } as CSSProperties
}

/** the gaps between blocks, the list markers and their columns, the short line above a list in semibold: worked out
 *  as RichText does for a sent note, and set on the editor's own elements after each change */
function paint(editor: LexicalEditor, classic: boolean) {
  const { keys, kinds, doc, first } = editor.getEditorState().read(() => {
    const nodes = $getRoot().getChildren()
    const doc: Line[] = [], first: number[] = []
    for (const n of nodes) { first.push(doc.length); doc.push(...$lines(n)) }
    return { keys: nodes.map((n) => n.getKey()), kinds: nodes.map((n) => ($isItemNode(n) ? n.getKind() : $isDividerNode(n) ? "hr" : $isCodeBlockNode(n) ? "code" : "")), doc, first }
  })
  const fl = flow(doc), blocks = parseRich(docToMd(doc))
  const known = fl.filter((f) => f.starts).length === blocks.length // else: words the box shows another way than the note will (rare); plain gaps
  const labels = blocks.map((_, i) => known && !classic && isLabel(blocks, i))
  const rows = keys.map((key, i) => {
    const l = doc[first[i]], f = fl[first[i]]
    return { el: editor.getElementByKey(key), l, f, kind: kinds[i], blank: l.k === "p" && !f.starts && !l.runs.some((r) => r.text.trim()), top: 0, label: false }
  })
  let b = -1
  for (const r of rows) {
    if (!r.f.starts) continue
    b++
    if (!known || b === 0) continue
    r.top = classic ? spaceClassic(blocks[b - 1], blocks[b], SIZE) : space(blocks[b - 1], blocks[b], SIZE, labels[b], !!labels[b - 1])
    r.label = labels[b]
  }
  // an empty line stands for the gap the note will have there: it takes the height of that gap, the block after it none
  let after = -1 // the gap of the next block that starts
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    if (r.f.starts) { after = r.top; if (i > 0 && rows[i - 1].blank) r.top = 0; continue }
    if (r.blank && r.el) r.el.style.lineHeight = after < 0 ? "" : `${Math.max(8, Math.round(after || SIZE * 0.75))}px`
  }
  // list markers, in columns as wide as the widest marker of their level
  for (let i = 0; i < rows.length;) {
    if (rows[i].l.k !== "li") { i++; continue }
    let end = i
    const w = [0, 0, 0]
    const marker = (r: (typeof rows)[number]) => (r.l.k !== "li" || r.l.kind === "check" ? "" : r.l.kind === "bullet" ? "•" : `${r.f.num}${r.l.mark}`)
    for (; end < rows.length && (rows[end].l.k === "li" || !rows[end].f.starts); end++) {
      const r = rows[end]
      if (r.l.k !== "li") continue
      const m = marker(r), d = r.f.depth
      w[d] = Math.max(w[d], Math.round(r.l.kind === "check" ? 23 : r.l.kind === "bullet" ? SIZE + 2 : (m.length - 1) * SIZE * 0.58 + SIZE * 0.75))
    }
    for (; i < end; i++) {
      const r = rows[i]
      if (r.l.k !== "li" || !r.el) continue
      const d = r.f.depth
      r.el.style.setProperty("--l", `${w.slice(0, d).reduce((a, x) => a + x, 0)}px`)
      r.el.style.setProperty("--w", `${w[d]}px`)
      r.el.dataset.marker = marker(r)
      if (d) r.el.dataset.deep = "1"
      else delete r.el.dataset.deep
    }
  }
  for (const r of rows) {
    if (!r.el) continue
    r.el.style.marginTop = r.top ? `${(r.kind === "hr" ? r.top + 3 : r.top).toFixed(1)}px` : ""
    r.el.style.fontWeight = r.label ? "600" : ""
    if (!r.blank) r.el.style.lineHeight = ""
  }
}

export const RichField = forwardRef<RichFieldHandle, RichFieldProps>(function RichField(props, ref) {
  const { value, placeholder, placeholderColor, label, maxHeight, marginBottom, tone, classic, weight, chips } = props
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<LexicalEditor | null>(null)
  const latest = useRef(props)
  latest.current = props
  /** the Markdown the app has from the box (or gave it): a different `value` is a note put in from outside */
  const emitted = useRef(value)
  /** what the box has given since the app last showed it the newest: `value` may still come round with one of these
   *  (the app draws a moment after a key), and that is not a note from outside */
  const echoes = useRef<string[]>([])
  const loading = useRef(false)
  const [blank, setBlank] = useState(!value)
  const isClassic = !!classic

  const load = (ed: LexicalEditor, md: string, focus = false) => {
    emitted.current = md
    echoes.current = []
    const el = ed.getRootElement()
    const here = focus || (!!el && document.activeElement === el)
    loading.current = true
    try {
      ed.update(() => {
        $fromMarkdown(md)
        if (here) $getRoot().selectEnd()
        else $setSelection(null)
      }, { tag: [LOAD, HISTORY_MERGE_TAG], discrete: true })
    } finally { loading.current = false }
    ed.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined)
    if (focus) ed.focus()
  }

  useLayoutEffect(() => {
    const el = host.current!
    const ed = createEditor({ namespace: "orbit", nodes: NODES, theme: THEME, onError: (e) => console.error(e) })
    editor.current = ed
    let caret = ""
    let live = false // the note is in: from here on a change is the writer's
    let line = "" // the line the cursor is in
    const typedIn = new Set<string>() // the lines written in since they were last read as Markdown
    const tidy = () => paint(ed, !!latest.current.classic)
    const off = mergeRegister(
      registerRichText(ed),
      registerHistory(ed, createEmptyHistoryState(), 400),
      registerRules(ed, () => loading.current),
      // keys: the composer first (Enter sends, the "/" list, Cmd/Ctrl+B I K); never while an IME is composing
      ed.registerCommand(KEY_DOWN_COMMAND, (e) => !e.isComposing && e.keyCode !== 229 && latest.current.onKey(e), COMMAND_PRIORITY_CRITICAL),
      ed.registerCommand(KEY_ESCAPE_COMMAND, () => true, COMMAND_PRIORITY_HIGH), // Esc never takes the cursor out of the box
      // a new line is a new block (the next list item, the next line of a quote); in code, a line of the code
      ed.registerCommand(INSERT_PARAGRAPH_COMMAND, () => $newLine(), COMMAND_PRIORITY_HIGH),
      ed.registerCommand(INSERT_LINE_BREAK_COMMAND, () => ed.dispatchCommand(INSERT_PARAGRAPH_COMMAND, undefined), COMMAND_PRIORITY_HIGH),
      ed.registerCommand(DELETE_CHARACTER_COMMAND, (back) => $removeAll() || (back && $backspaceAtStart()), COMMAND_PRIORITY_HIGH),
      ...[DELETE_WORD_COMMAND, DELETE_LINE_COMMAND].map((cmd) => ed.registerCommand(cmd, () => $removeAll(), COMMAND_PRIORITY_HIGH)),
      ed.registerCommand(KEY_TAB_COMMAND, (e) => {
        const c = $caret()
        if (c && $isCodeBlockNode(c.block)) { e.preventDefault(); c.sel.insertText("  "); return true }
        if (!$indent(e.shiftKey)) return false
        e.preventDefault()
        return true
      }, COMMAND_PRIORITY_HIGH),
      // only the formats a note can keep
      ed.registerCommand(FORMAT_TEXT_COMMAND, (f) => { $formatWords(f); return true }, COMMAND_PRIORITY_HIGH),
      ed.registerCommand(FORMAT_ELEMENT_COMMAND, () => true, COMMAND_PRIORITY_HIGH),
      ed.registerCommand(INDENT_CONTENT_COMMAND, () => true, COMMAND_PRIORITY_HIGH),
      ed.registerCommand(OUTDENT_CONTENT_COMMAND, () => true, COMMAND_PRIORITY_HIGH),
      ed.registerCommand(DROP_COMMAND, (e) => { e.preventDefault(); return true }, COMMAND_PRIORITY_HIGH),
      ed.registerCommand(PASTE_COMMAND, (e) => {
        const d = "clipboardData" in e ? e.clipboardData : null
        if (!d) return false
        e.preventDefault()
        $paste(d)
        return true
      }, COMMAND_PRIORITY_HIGH),
      ...[COPY_COMMAND, CUT_COMMAND].map((cmd) => ed.registerCommand(cmd, (e) => {
        const d = e && "clipboardData" in e ? e.clipboardData : null
        if (!d) return false
        if ($copy((t) => d.setData("text/plain", t), cmd === CUT_COMMAND)) e!.preventDefault()
        return true
      }, COMMAND_PRIORITY_HIGH)),
      ed.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves, tags }) => {
        const p = latest.current
        const changed = dirtyElements.size > 0 || dirtyLeaves.size > 0
        if (changed) {
          tidy()
          setBlank(editorState.read($isBlank))
          if (tags.has(LOAD)) typedIn.clear()
          else if (live) {
            for (const k of dirtyElements.keys()) typedIn.add(k)
            const md = editorState.read($toMarkdown)
            if (md !== emitted.current) { echoes.current.push(emitted.current = md); p.onChange(md) }
          }
        }
        const sel = editorState.read(() => { const s = $getSelection(); return { info: $caretInfo(), line: $caret()?.block.getKey() ?? "", on: $isNodeSelection(s) ? s.getNodes().map((n) => n.getKey()) : [] } })
        for (const hr of Array.from(el.querySelectorAll(".ob-hr"))) hr.classList.remove("ob-on")
        for (const k of sel.on) ed.getElementByKey(k)?.classList.add("ob-on")
        const info = sel.info ?? { before: "", after: "", collapsed: true, atom: true }
        const key = `${info.before}\n${info.after}\n${info.collapsed}${info.atom}`
        if (key !== caret) { caret = key; p.onCaret(info) }
        const quiet = tags.has(LOAD) || tags.has("historic") || ed.isComposing() // a note put in, undo, an IME at work
        // Markdown just typed becomes its format
        if (changed && !quiet && !tags.has(SHORTCUT) && editorState.read($wantsShortcut)) ed.update(() => { $shortcut() }, { tag: SHORTCUT })
        // the cursor left a line that was written in: the line shows as the note will (markers typed out of order, a
        // link whose address was typed last)
        if (sel.line !== line) {
          const left = line
          line = sel.line
          if (left && typedIn.delete(left) && !quiet) {
            ed.update(() => { const b = $getNodeByKey(left); if ($isElementNode(b) && b.isAttached()) $rereadLine(b) }, { tag: [SHORTCUT, HISTORY_MERGE_TAG] })
          }
        }
      }),
    )
    /** the checklist item whose box is under the pointer */
    const boxAt = (e: MouseEvent): HTMLElement | null => {
      const t = e.target as HTMLElement | null
      const li = t?.closest?.('.ob-li[data-kind="check"]') as HTMLElement | null
      if (!li || t !== li) return null
      const left = li.getBoundingClientRect().left + (parseFloat(li.style.getPropertyValue("--l")) || 0)
      return e.clientX < left - 6 || e.clientX > left + 20 ? null : li
    }
    // a click on a checklist box ticks it (the cursor stays where it was); on a divider selects it
    const down = (e: MouseEvent) => { if (boxAt(e)) e.preventDefault() }
    const click = (e: MouseEvent) => {
      const hr = (e.target as HTMLElement | null)?.closest?.(".ob-hr")
      if (hr) { ed.update(() => { const n = $getNearestNodeFromDOMNode(hr); if (n) $selectNode(n) }); return }
      const li = boxAt(e)
      if (!li) return
      e.preventDefault()
      ed.update(() => { const n = $getNearestNodeFromDOMNode(li); if ($isItemNode(n)) n.setChecked(!n.getChecked()) })
    }
    const c0 = () => latest.current.onComposing(true)
    // the IME is done: its words may hold a #tag or a marker
    const c1 = () => {
      latest.current.onComposing(false)
      setTimeout(() => ed.update(() => { const s = $getSelection(); if ($isRangeSelection(s)) s.anchor.getNode().markDirty() }, { tag: HISTORY_MERGE_TAG }), 0)
    }
    const focus = () => latest.current.onFocus(), blur = () => latest.current.onBlur()
    el.addEventListener("mousedown", down)
    el.addEventListener("click", click)
    el.addEventListener("compositionstart", c0)
    el.addEventListener("compositionend", c1)
    el.addEventListener("focus", focus)
    el.addEventListener("blur", blur)
    ed.setRootElement(el)
    load(ed, latest.current.value, !!latest.current.focusNow)
    live = true
    return () => {
      off()
      el.removeEventListener("mousedown", down)
      el.removeEventListener("click", click)
      el.removeEventListener("compositionstart", c0)
      el.removeEventListener("compositionend", c1)
      el.removeEventListener("focus", focus)
      el.removeEventListener("blur", blur)
      ed.setRootElement(null)
      editor.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // a note from outside: sent (empty again), a note opened to edit, the saved draft
  useEffect(() => {
    const ed = editor.current
    if (!ed) return
    if (value === emitted.current) { echoes.current = []; return }
    const i = echoes.current.indexOf(value)
    if (i >= 0) { echoes.current.splice(0, i + 1); return } // an older answer of the box's own: the newest is on its way
    load(ed, value)
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (editor.current) paint(editor.current, isClassic) }, [isClassic])

  useImperativeHandle(ref, () => {
    const run = (f: () => void) => { const ed = editor.current; if (!ed) return; ed.focus(); ed.update(f, { discrete: true }) }
    return {
      focus: () => editor.current?.focus(),
      replaceAround: (before, after, text) => run(() => $replaceAround(before, after, text)),
      format: (f) => run(() => (f === "bold" || f === "italic" ? $formatWords(f) : f === "link" ? $link() : $applyBlock(f))),
      slash: (kind, n) => run(() => $slash(kind, n)),
    }
  }, [])

  const style = useMemo(() => vars(tone, classic, weight, maxHeight), [tone, classic, weight, maxHeight])
  // the tags that have a colour of their own
  const tagCss = useMemo(() => Object.entries(chips).map(([t, c]) => `.ob-rich .ob-tag[data-tag="${t.replace(/["\\\n]/g, "")}"]{background:${c.fill};color:${c.text}}`).join("\n"), [chips])
  return createElement("div", { style: { position: "relative", flexGrow: 1, flexShrink: 1, flexBasis: "0%", minWidth: 0, marginBottom, ...style } },
    createElement("style", null, CSS + tagCss),
    createElement("div", {
      ref: host, className: "ob-rich", contentEditable: true, suppressContentEditableWarning: true, role: "textbox", "aria-multiline": true, "aria-label": label,
      "aria-placeholder": placeholder, spellCheck: true, autoCapitalize: "sentences", "data-rich": "1",
    }),
    blank && createElement("div", { className: "ob-ph", "aria-hidden": true, style: { color: placeholderColor } }, placeholder),
  )
})
