/**
 * Pasted HTML (a web page, Google Docs, Notion…) → the note's Markdown subset. Works on a parsed, inert document
 * (DOMParser): nothing is ever put into the page. Returns null when the HTML has no real structure (plain text, or a
 * code editor's coloured spans), so the plain text is pasted instead. Unit-tested in htmlToMd.test.ts with fake nodes.
 */
import { isUrl, safeUrl } from "./rich"

/** the part of the DOM this needs */
export type DNode = { nodeType: number; nodeName: string; textContent: string | null; childNodes: ArrayLike<DNode>; getAttribute?(n: string): string | null }

const SKIP = new Set(["STYLE", "SCRIPT", "HEAD", "META", "LINK", "TITLE", "TEMPLATE", "NOSCRIPT", "SVG", "IMG", "PICTURE", "VIDEO", "AUDIO", "IFRAME", "OBJECT", "BUTTON", "SELECT", "TEXTAREA"])
const BLOCK = new Set(["P", "DIV", "SECTION", "ARTICLE", "MAIN", "HEADER", "FOOTER", "ASIDE", "NAV", "FIGURE", "FIGCAPTION", "ADDRESS", "DL", "DT", "DD", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "UL", "OL", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "HR", "BODY", "HTML"])
const STRUCTURE = new Set(["UL", "OL", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "STRONG", "B", "EM", "I", "BLOCKQUOTE", "HR", "DEL", "S", "STRIKE"])

const name = (n: DNode) => n.nodeName.toUpperCase()
const kids = (n: DNode) => Array.from(n.childNodes)
const attr = (n: DNode, a: string) => n.getAttribute?.(a) ?? ""
const isEl = (n: DNode) => n.nodeType === 1
/** Google Docs wraps everything in a <b style="font-weight:normal" id="docs-internal-guid-…"> */
const docsWrap = (n: DNode) => /^docs-internal-guid/.test(attr(n, "id"))

function some(n: DNode, f: (n: DNode) => boolean): boolean {
  return (isEl(n) && f(n)) || kids(n).some((k) => some(k, f))
}
const weight = (n: DNode) => attr(n, "style").match(/font-weight:\s*(\w+)/i)?.[1].toLowerCase()
const bold = (n: DNode) => {
  const w = weight(n)
  if (w) return w === "bold" || w === "bolder" || Number(w) >= 600
  return name(n) === "B" || name(n) === "STRONG"
}
const italic = (n: DNode) => {
  const s = attr(n, "style").match(/font-style:\s*(\w+)/i)?.[1].toLowerCase()
  return s ? s === "italic" || s === "oblique" : name(n) === "I" || name(n) === "EM"
}
const struck = (n: DNode) => ["S", "DEL", "STRIKE"].includes(name(n)) || /text-decoration(?:-line)?:[^;]*line-through/i.test(attr(n, "style"))

type Ctx = { b?: boolean; i?: boolean; s?: boolean }

/** marker around each line's words, spaces kept outside */
const wrap = (t: string, m: string) => t.split("\n").map((l) => { const x = l.trim(); return x ? l.replace(x, () => m + x + m) : l }).join("\n")

function inline(n: DNode, ctx: Ctx): string {
  if (n.nodeType === 3) return (n.textContent ?? "").replace(/[\s ]+/g, " ")
  if (!isEl(n) || SKIP.has(name(n))) return ""
  const tag = name(n)
  if (tag === "BR") return "\n"
  if (tag === "CODE" || tag === "KBD" || tag === "SAMP" || tag === "TT") {
    const t = (n.textContent ?? "").replace(/\s+/g, " ").trim()
    return !t ? "" : t.includes("`") ? t : `\`${t}\``
  }
  const now: Ctx = { ...ctx }
  let m = ""
  if (!docsWrap(n)) {
    if (!ctx.b && bold(n)) { now.b = true; m += "**" }
    if (!ctx.i && italic(n)) { now.i = true; m += "*" }
  }
  const strike = !ctx.s && struck(n)
  if (strike) now.s = true
  if (tag === "A") {
    const href = attr(n, "href").trim()
    const t = kids(n).map((k) => inline(k, now)).join("").replace(/\s+/g, " ")
    const label = t.trim()
    if (!label) return ""
    if (!safeUrl(href) || /[\s<>]/.test(href)) return t
    if (label === href || label === href.replace(/\/$/, "")) return t.replace(label, () => href)
    if (isUrl(label) || /[\[\]]/.test(label)) return t
    return t.replace(label, () => `[${label}](${href.replace(/\(/g, "%28").replace(/\)/g, "%29")})`)
  }
  let t = kids(n).map((k) => inline(k, now)).join("")
  if (m) t = wrap(t, m)
  return strike ? wrap(t, "~~") : t
}

const tidy = (t: string) => t.split("\n").map((l) => l.replace(/ {2,}/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "")

/** a piece of output; tight = only a new line before it, not an empty one */
type Out = { text: string; tight?: boolean }

function list(n: DNode, indent: string, ctx: Ctx): string[] {
  const out: string[] = []
  const ordered = name(n) === "OL"
  let num = parseInt(attr(n, "start"), 10) || 1
  let pad = "  "
  for (const li of kids(n)) {
    if (!isEl(li)) continue
    if (name(li) === "UL" || name(li) === "OL") { out.push(...list(li, indent + pad, ctx)); continue } // Google Docs nests like this
    if (SKIP.has(name(li))) continue
    const box = checkbox(li)
    const marker = box ? `- [${box.on ? "x" : " "}] ` : ordered ? `${num++}. ` : "- "
    pad = ordered && !box ? "   " : "  "
    const own: string[] = []
    const nested: string[] = []
    const run: DNode[] = []
    const flush = () => { const t = tidy(run.map((k) => inline(k, ctx)).join("")); if (t) own.push(t); run.length = 0 }
    const walk = (p: DNode) => {
      for (const k of kids(p)) {
        const t = name(k)
        if (isEl(k) && (t === "UL" || t === "OL")) { flush(); nested.push(...list(k, indent + pad, ctx)) }
        else if (isEl(k) && BLOCK.has(t)) { flush(); if (some(k, (x) => x !== k && BLOCK.has(name(x)))) walk(k); else { run.push(k); flush() } }
        else run.push(k)
      }
    }
    walk(li)
    flush()
    const text = own.join("\n").split("\n").filter((l) => l.trim())
    if (text.length) out.push(indent + marker + text[0], ...text.slice(1).map((l) => indent + pad + l))
    out.push(...nested)
  }
  return out
}

function checkbox(li: DNode): { on: boolean } | null {
  const role = attr(li, "role") === "checkbox"
  if (role) return { on: attr(li, "aria-checked") === "true" }
  let found: DNode | null = null
  const look = (n: DNode) => { for (const k of kids(n)) { if (found || !isEl(k) || name(k) === "UL" || name(k) === "OL") continue; if (name(k) === "INPUT" && attr(k, "type").toLowerCase() === "checkbox") found = k; else look(k) } }
  look(li)
  return found ? { on: (found as DNode).getAttribute?.("checked") != null } : null
}

function blocks(n: DNode, ctx: Ctx, out: Out[]) {
  let run: DNode[] = []
  const flush = (tight: boolean) => {
    const t = tidy(run.map((k) => inline(k, ctx)).join(""))
    if (t) out.push({ text: t, tight })
    run = []
  }
  for (const k of kids(n)) {
    const t = name(k)
    if (!isEl(k) || SKIP.has(t)) { if (k.nodeType === 3) run.push(k); continue }
    // an inline wrapper (Google Docs' <b>, a <span>) around blocks: look inside it
    const hasBlocks = some(k, (x) => x !== k && BLOCK.has(name(x)))
    if (!BLOCK.has(t)) { if (hasBlocks) { flush(false); blocks(k, ctx, out) } else run.push(k); continue }
    flush(false)
    if (/^H[1-6]$/.test(t)) {
      const x = tidy(inline(k, { ...ctx, b: true })).replace(/\n+/g, " ")
      if (x) out.push({ text: `${"#".repeat(Math.min(3, Number(t[1])))} ${x}` })
    } else if (t === "UL" || t === "OL") {
      const x = list(k, "", ctx)
      if (x.length) out.push({ text: x.join("\n"), tight: !!out.length && /^(#|\*\*[^\n]*\*\*:?$)/.test(out[out.length - 1].text) })
    } else if (t === "LI") { // a loose <li> (part of a list was copied)
      const x = list({ nodeType: 1, nodeName: "UL", textContent: "", childNodes: [k] }, "", ctx)
      if (x.length) out.push({ text: x.join("\n"), tight: /^- /.test(out[out.length - 1]?.text ?? "") })
    } else if (t === "BLOCKQUOTE") {
      const inner: Out[] = []
      blocks(k, ctx, inner)
      const x = join(inner)
      if (x) out.push({ text: x.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n") })
    } else if (t === "PRE") {
      const x = (k.textContent ?? "").replace(/\s+$/, "").replace(/^\n+/, "")
      if (x) out.push({ text: x.includes("```") ? x : `\`\`\`\n${x}\n\`\`\`` })
    } else if (t === "HR") out.push({ text: "---" })
    else if (t === "TR") {
      const x = kids(k).filter(isEl).map((c) => tidy(inline(c, ctx)).replace(/\n+/g, " ")).filter(Boolean).join(" | ")
      if (x) out.push({ text: x, tight: true })
    } else if (hasBlocks) blocks(k, ctx, out)
    else { run.push(k); flush(t !== "P") } // <div> lines stay together, <p> gets a gap
  }
  flush(false)
}

const join = (out: Out[]) => out.map((o, i) => (i ? (o.tight ? "\n" : "\n\n") : "") + o.text).join("").trim()

/** the Markdown for a parsed body, or null = paste the plain text */
export function nodesToMd(body: DNode): string | null {
  const real = some(body, (n) => (docsWrap(n) ? some(n, (x) => name(x) === "SPAN" && (bold(x) || italic(x))) : (STRUCTURE.has(name(n)) && !((name(n) === "B" || name(n) === "STRONG") && !bold(n))) || (name(n) === "A" && safeUrl(attr(n, "href").trim()))))
  if (!real) return null
  const out: Out[] = []
  blocks(body, {}, out)
  return join(out) || null
}

/** web only */
export function htmlToMd(html: string): string | null {
  if (!html || html.length > 1_000_000 || typeof DOMParser === "undefined") return null
  try { return nodesToMd(new DOMParser().parseFromString(html, "text/html").body as unknown as DNode) } catch { return null }
}
