/** a note's text: the Markdown subset of lib/rich.ts as calm blocks (lists, headings, quote, code…). A one-paragraph
 *  note renders as the single Text it always was. Never flex: 1 here (see Body in DayViews): text columns use
 *  flexShrink, so a chat bubble still hugs a short list. */
import { memo, useCallback, useRef, type ReactNode } from "react"
import { Linking, Platform, Pressable, Text, View, type TextStyle } from "react-native"
import { isSimple, parseRich, type Block, type Span } from "../lib/rich"
import { alpha, chipOn, linkOn, mix, onFill, tagOn, type Tone } from "../lib/themes"
import { useWordsSelectable } from "./hold"
import { Icon } from "./Icon"
import { TagChip } from "./TagChip"
import { useTagColor } from "./tagColor"
import { useTheme } from "./ThemeProvider"
import { cjk, inter } from "./theme"

const web = Platform.OS === "web"
const MONO = web ? "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" : Platform.OS === "ios" ? "Menlo" : "monospace"

type Look = {
  text: string
  size: number
  /** weight of normal words; bold is 600 (700 when the note itself is 500) */
  weight?: 300 | 400 | 500
  /** the surface it is written on (default: the page) */
  tone?: Tone
  /** a finished note is dimmed */
  done?: boolean
  /** the note's trailing tags ("work trading"): chips after the last words, or on a line of their own */
  tail?: string
  /** select mode: links and checkboxes do nothing, a tap selects the note */
  inert?: boolean
  /** the tags on a line of their own under the words */
  stack?: boolean
}

export function RichText({ onCheck, ...look }: Look & { /** tap a checklist item (its line in the text) */ onCheck?: (line: number) => void }) {
  // a stable handler, so a note is not drawn again for every key typed in the composer
  const latest = useRef(onCheck)
  latest.current = onCheck
  const check = useCallback((line: number) => latest.current?.(line), [])
  return <Blocks {...look} onCheck={onCheck && !look.inert ? check : undefined} />
}

const Blocks = memo(function Blocks({ text, size, weight = 400, tone, done, tail, inert, onCheck, stack }: Look & { onCheck?: (line: number) => void }) {
  const theme = useTheme()
  const on = tone ?? theme
  const blocks = parseRich(text)
  const classic = !!theme.classic
  const sel = useWordsSelectable()
  const ink = !done ? on.ink : classic ? mix(on.ink, on.bg, 0.55) : on.sub
  const sub = on.sub
  const simple = isSimple(blocks)
  const line = size * (simple || classic ? 1.5 : 1.55) // longer notes get more air
  const base = (extra?: TextStyle) => cjk(weight, size, { lineHeight: line, color: ink, flexShrink: 1, ...extra })
  const look = { size, weight, on, inert, ink }
  const tags = tail ? tail.split(" ") : []
  if (simple) {
    const b = blocks[0]
    if (b?.k !== "p" && !tags.length) return null
    const words = b?.k === "p" ? <Text selectable={sel} style={base()}><Spans spans={b.spans} {...look} /></Text> : null
    // under the words (Chat bubbles in the apps: a wrapping row in a bubble sized to its words was measured one line
    // short on Android, and the next bubble covered the tags)
    if (tags.length && stack) return <View>{words}<View style={{ marginTop: words ? size * 0.45 : 0 }}><Chips tags={tags} on={on} size={size} done={done} /></View></View>
    // beside a short text, else they wrap to a line below it
    return tags.length ? <Chips tags={tags} on={on} size={size} done={done}>{words}</Chips> : words
  }
  const cols = columns(blocks, size)
  const labels = blocks.map((_, i) => !classic && isLabel(blocks, i))
  const title = (level: number) => (classic ? size + 3 - level : size + 1 + (3 - level) * 1.5)
  return (
    <View style={{ flexShrink: 1 }}>
      {blocks.map((b, i) => {
        const marginTop = classic ? spaceClassic(blocks[i - 1], b, size) : space(blocks[i - 1], b, size, labels[i], !!labels[i - 1])
        if (b.k === "hr") return <View key={i} style={{ height: 1, marginTop: marginTop + 3, marginBottom: 3, backgroundColor: on.hair }} />
        if (b.k === "code") return (
          <View key={i} style={{ marginTop, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 11, backgroundColor: on.code }}>
            <Text selectable={sel} style={{ fontFamily: MONO, fontSize: size - 2.5, lineHeight: (size - 2.5) * 1.55, color: ink }}>{b.text}</Text>
          </View>
        )
        if (b.k === "quote") return (
          <View key={i} style={{ marginTop, borderLeftWidth: 2, borderLeftColor: classic ? on.hair : on.ring, paddingLeft: 11 }}>
            <Text selectable={sel} style={base({ color: sub })}><Spans spans={b.spans} {...look} /></Text>
          </View>
        )
        if (b.k !== "li") return (
          <Text key={i} selectable={sel} accessibilityRole={b.k === "h" ? "header" : undefined}
            style={b.k === "h" ? cjk(600, title(b.level), { lineHeight: classic ? line : line + 2, color: ink, marginTop }) : labels[i] ? cjk(600, size, { lineHeight: line, color: ink, marginTop }) : base({ marginTop })}>
            <Spans spans={b.spans} {...look} {...(b.k === "h" ? { bold: true, size: title(b.level) } : labels[i] ? { bold: true } : {})} />
          </Text>
        )
        const { left, width } = cols[i]
        const ticked = b.check === true
        const row = (
          <>
            <View style={{ width, flexShrink: 0 }}>
              {b.check !== undefined ? <Tick on={ticked} tone={on} done={done} top={(line - 14) / 2 + size * 0.06} />
                // not selectable: selecting text on the web copies the words, not loose markers
                : b.marker === "•" ? <Text selectable={false} style={inter(400, size, { lineHeight: line, color: sub, marginLeft: 1, opacity: b.depth ? 0.5 : 1 })}>•</Text>
                : b.marker ? <Text selectable={false} style={cjk(weight, size, { lineHeight: line, color: sub, fontVariant: ["tabular-nums"] })}>{b.marker}</Text> : null}
            </View>
            <View style={{ flexShrink: 1 }}>
              <Text selectable={sel} style={base(ticked && !done ? { color: classic && !on.dark && !onFill(theme.classic, on) ? "#7B828E" : sub } : undefined)}><Spans spans={b.spans} {...look} /></Text>
            </View>
          </>
        )
        const style = { flexDirection: "row" as const, marginTop, marginLeft: left }
        if (b.check === undefined || !onCheck) return <View key={i} style={style}>{row}</View>
        return (
          // not SOLID: a tap ticks it, but a long press on it opens the note's options like anywhere else on the note
          // (a note of only to-dos had nowhere left to hold)
          <Pressable key={i} {...({ dataSet: { todo: "1" } } as object)} style={[style, web ? ({ outlineStyle: "none", cursor: "pointer" } as object) : null]} hitSlop={{ left: 8, right: 8, top: 4, bottom: 4 }}
            accessibilityRole="checkbox" aria-checked={ticked} accessibilityLabel={b.spans.map((s) => s.text).join("")}
            // a long press opens the options (or selects the words): without this its release would also tick the item
            delayLongPress={380} onLongPress={() => {}}
            onPress={() => { if (!(web && window.getSelection?.()?.toString())) onCheck(b.line) }}>
            {row}
          </Pressable>
        )
      })}
      {tags.length > 0 && <View style={{ marginTop: size * 0.7 }}><Chips tags={tags} on={on} size={size} done={done} /></View>}
    </View>
  )
})

/** the note's trailing tags, on the same line as `children` (its text) when there is room */
export function Chips({ tags, on, size, done, children }: { tags: string[]; on: Tone; size: number; done?: boolean; children?: ReactNode }) {
  const chip = size - 3, gap = (size * 1.5 - Math.round(chip * 1.6)) / 2
  const sel = useWordsSelectable()
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", columnGap: 6, rowGap: 3, flexShrink: 1 }}>
      {children}
      {tags.map((x) => <View key={x} style={{ maxWidth: "100%", marginVertical: gap }}><TagChip tag={x} on={on} size={chip} dim={done} selectable={sel} /></View>)}
    </View>
  )
}

/** a tag inside a sentence. Text inside text can only be a rounded chip on the web; the apps ignore its padding and
 *  corners, so there it is the chip's text alone */
function Tag({ tag, on, size, bold, dim }: { tag: string; on: Tone; size: number; bold?: boolean; /** on a finished note */ dim?: boolean }) {
  const picked = useTagColor()(tag), { fill, text } = chipOn(picked, on)
  const { classic } = useTheme()
  if (classic && !web) return <Text style={cjk(bold ? 600 : 500, size, { color: dim ? undefined : picked ? tagOn(picked, on) : on.ink })}>#{tag}</Text>
  if (classic) { // the same pill as the tags after the words (TagChip): the name alone, white or soft grey, smoky on a dark bubble
    const tint = onFill(classic, on)
    const plain = !tint && !on.dark && !picked, smoky = !tint && on.dark && !picked
    const pill = { backgroundColor: smoky ? "rgba(255,255,255,0.12)" : !plain ? fill : classic.flat ? "#F0F1F3" : "#FFFFFF", borderRadius: 14, paddingHorizontal: 9, paddingVertical: 2.5, whiteSpace: "nowrap", opacity: dim ? 0.6 : 1,
      ...(plain && !classic.flat ? { boxShadow: "0px 1px 5px rgba(28,31,36,0.10)" } : null) }
    return <Text style={cjk(500, Math.max(11, size - 4), { color: plain ? "#1C1F24" : smoky ? "#D6DAE0" : text, ...(pill as object) })}>{tag}</Text>
  }
  return <Text style={cjk(bold ? 600 : 500, web ? size - 2 : size, { color: text, ...(web ? { backgroundColor: fill, borderRadius: 99, paddingHorizontal: 7, paddingVertical: 1.5, whiteSpace: "nowrap" } as object : null) })}>#{tag}</Text>
}

/** does it probably take more than one line? (Chinese characters take two places) */
const long = (b: Block) => "spans" in b && b.spans.reduce((n, x) => n + x.text.length + x.text.replace(/[^\u2e80-\uffef]/g, "").length, 0) > 60

/** the gap above a block: clearly more than the gap between two lines, so every item and section reads as its own;
 *  most above a title, so it belongs to what follows. `label` / `after` = this block / the one above is a label */
export function space(prev: Block | undefined, b: Block, size: number, label: boolean, after: boolean): number {
  if (!prev) return 0
  if (prev.k === "h") return size * 0.3
  if (b.k === "h" || label) return size * 1.15
  if (after) return long(b) ? size * 0.45 : size * 0.25
  // short items sit close, like a plain list; items that run over several lines need a gap to stand apart
  if (b.k === "li" && prev.k === "li") return b.gap ? size * 0.7 : long(b) || long(prev) ? size * 0.5 : size * 0.16
  return b.gap ? size * 0.75 : size * 0.4
}

/** the same in Classic: everything a little closer */
export function spaceClassic(prev: Block | undefined, b: Block, size: number): number {
  if (!prev) return 0
  if (prev.k === "h") return b.gap ? 5 : 3
  if (b.k === "h") return b.gap ? size * 0.95 : size * 0.6
  if (b.k === "li" && prev.k === "li") return b.gap ? 7 : 3
  const calm = [b.k, prev.k].some((k) => k === "code" || k === "quote" || k === "hr")
  return b.gap ? size * 0.65 : calm ? 6 : 3
}

/** a short line right above a list ("Before we go") is that list's title: drawn semibold, like a small heading */
export function isLabel(blocks: readonly Block[], i: number): boolean {
  const b = blocks[i], next = blocks[i + 1], prev = blocks[i - 1]
  if (b.k !== "p" || next?.k !== "li" || next.marker === "" || (prev && prev.k !== "h" && !b.gap && prev.k !== "li")) return false
  const text = b.spans.map((x) => (x.tag ? `#${x.tag}` : x.text)).join("").trim()
  const wide = text.replace(/[^\u2e80-\uffef]/g, "").length // Chinese characters take two places
  return text.length + wide <= 60 && !/\n/.test(text) && !/[.。!！?？,，;；]$/.test(text)
}

/** marker columns: per list and level the width of its widest marker; deeper levels start under the text above */
function columns(blocks: readonly Block[], size: number): { left: number; width: number }[] {
  const out: { left: number; width: number }[] = []
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].k !== "li") { out.push({ left: 0, width: 0 }); continue }
    let end = i
    const w = [0, 0, 0]
    for (; end < blocks.length; end++) {
      const b = blocks[end]
      if (b.k !== "li") break
      const one = b.check !== undefined ? 23 : b.marker === "•" ? size + 2 : b.marker ? (b.marker.length - 1) * size * 0.58 + size * 0.75 : 0
      w[b.depth] = Math.max(w[b.depth], Math.round(one))
    }
    for (; i < end; i++) {
      const b = blocks[i]
      if (b.k === "li") out.push({ left: w.slice(0, b.depth).reduce((a, x) => a + x, 0), width: w[b.depth] })
    }
    i--
  }
  return out
}

/** a checklist box: a thin ring, or filled with a tick */
function Tick({ on, tone, done, top }: { on: boolean; tone: Tone; done?: boolean; top: number }) {
  return (
    <View style={{ width: 14, height: 14, borderRadius: 4.5, marginTop: top, opacity: done ? 0.5 : 1, alignItems: "center", justifyContent: "center", borderWidth: on ? 0 : 1.2, borderColor: mix(tone.ink, tone.bg, 0.5), backgroundColor: on ? tone.sub : "transparent" }}>
      {on && <Icon name="check" size={11} color={tone.bg} sw={3} />}
    </View>
  )
}

const open = (url: string) => { Linking.openURL(url).catch(() => {}) }

function Spans({ spans, size, weight, on, inert, ink, bold }: { spans: Span[]; size: number; weight: number; on: Tone; inert?: boolean; ink: string; bold?: boolean }) {
  return spans.map((s, i) => {
    if (s.tag) return <Tag key={i} tag={s.tag} on={on} size={size} bold={bold || s.b} dim={ink !== on.ink} />
    const st: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {}
    if (s.b && !bold) st.fontWeight = weight === 500 ? "700" : "600"
    if (s.i) st.fontStyle = "italic"
    if (s.code) Object.assign(st, { fontFamily: MONO, fontSize: size - 1.5, backgroundColor: on.code }, web ? { borderRadius: 5, paddingHorizontal: 4, paddingVertical: 1 } : null)
    if (s.s) { st.textDecorationLine = "line-through"; st.textDecorationColor = on.sub }
    if (s.url) {
      st.textDecorationLine = s.s ? "underline line-through" : "underline"
      const c = linkOn(on, ink !== on.ink)
      st.color = c
      st.textDecorationColor = alpha(c, 0.4)
      if (web) Object.assign(st, { textUnderlineOffset: 3 })
      if (inert) return <Text key={i} style={st}>{s.text}</Text>
      // web: a real link in a new tab (middle click and "copy link" work); the tap never reaches the card around it
      const link = web
        ? { href: s.url, hrefAttrs: { target: "_blank", rel: "noopener noreferrer" }, onClick: (e: any) => e.stopPropagation() }
        : { onPress: () => open(s.url!) }
      return <Text key={i} accessibilityRole="link" {...(link as object)} style={st}>{s.text}</Text>
    }
    return Object.keys(st).length ? <Text key={i} style={st}>{s.text}</Text> : s.text
  })
}
