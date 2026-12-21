/** Each span (Day, Week, Month, All, Files) keeps its own filter of the moment (EV0-112): set on Day, it stays on Day;
 *  Week has its own. Kept on this device (prefs "spanFilters"), like the other small settings. A saved view's filter is
 *  not one of these: lib/viewState keeps it apart, and going back to All notes brings the span's own filter back. */
import { SPANS, isSpan, type Span } from "./calendar"
import { cleanFilter, isEmpty, NO_FILTER, sameFilter, type Filter } from "./views"

/** the spans that have a filter of their own (an empty one is left out) */
export type SpanFilters = Partial<Record<Span, Filter>>

export const filterOf = (m: SpanFilters, span: Span | undefined): Filter => (span && m[span]) || NO_FILTER

/** the same map with this span's filter set (the same map when nothing changes; an empty filter clears the span) */
export function withSpanFilter(m: SpanFilters, span: Span, f: Filter): SpanFilters {
  if (sameFilter(filterOf(m, span), f)) return m
  const { [span]: _, ...rest } = m
  return isEmpty(f) ? rest : { ...rest, [span]: f }
}

/** what is stored: null when no span has a filter */
export function storeSpanFilters(m: SpanFilters): string | null {
  const out: Record<string, Filter> = {}
  for (const s of SPANS) if (m[s] && !isEmpty(m[s]!)) out[s] = m[s]!
  return Object.keys(out).length ? JSON.stringify(out) : null
}

/** the stored map. Before EV0-112 one filter narrowed every span (prefs "filter", with no view in use): when nothing
 *  per span is stored yet, every span starts with that one, so nothing changes on the page at the update */
export function readSpanFilters(raw: string | null | undefined, legacy?: Filter | null): SpanFilters {
  if (raw == null) {
    if (!legacy || isEmpty(legacy)) return {}
    return Object.fromEntries(SPANS.map((s) => [s, legacy]))
  }
  let o: unknown
  try { o = JSON.parse(raw) } catch { return {} }
  if (!o || typeof o !== "object" || Array.isArray(o)) return {}
  const m: SpanFilters = {}
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (!isSpan(k)) continue
    const f = cleanFilter(v)
    if (!isEmpty(f)) m[k] = f
  }
  return m
}
