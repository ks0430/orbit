/** search results (pure): a short excerpt around the first match, cut into plain and matching parts */
export type Part = { text: string; hit: boolean }

/** every match of q in text (any case) */
export function highlight(text: string, q: string): Part[] {
  const k = q.trim().toLowerCase()
  if (!k) return text ? [{ text, hit: false }] : []
  const low = text.toLowerCase()
  // a few letters change length in lower case (İ): then positions don't line up, so don't mark anything
  if (low.length !== text.length) return [{ text, hit: false }]
  const out: Part[] = []
  let i = 0
  for (let at = low.indexOf(k); at >= 0; at = low.indexOf(k, i)) {
    if (at > i) out.push({ text: text.slice(i, at), hit: false })
    out.push({ text: text.slice(at, at + k.length), hit: true })
    i = at + k.length
  }
  if (i < text.length) out.push({ text: text.slice(i), hit: false })
  return out
}

/** one line of text that starts a little before the first match, so it shows within the two lines of a result */
export function excerpt(text: string, q: string, lead = 36): string {
  const one = text.replace(/\s+/g, " ").trim()
  const at = one.toLowerCase().indexOf(q.trim().toLowerCase())
  if (at <= lead + 12) return one
  const from = at - lead
  const space = one.indexOf(" ", from)
  return `…${one.slice(space >= 0 && space < at ? space + 1 : from)}`
}
