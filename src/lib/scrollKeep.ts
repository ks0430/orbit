/** Where each page was scrolled to (EV0-119): Day (by its day and layout), Week (by its week), Month, All (by its
 *  layout) and Files each remember their place while the app is open, so a switch away and back lands there again, not
 *  at the top. Kept in memory only (not across restarts), one for each filter / saved view it was taken under (`sig`): under
 *  another filter the old place means nothing and the page opens as it always did; back under the first one (the
 *  browser's Back, EV0-141) its own place is there again. Written from scroll events into a
 *  plain map: nothing draws again while scrolling (EV0-111). */
export type Kept = {
  /** how far down the page was */
  y: number
  /** the filter and saved view in use then */
  sig: string
  /** it was at the end (Day: the newest note): it opens there again, as on a first visit */
  bottom?: boolean
  /** chunked pages (All · List, Files): how many rows were drawn, so the place is there to land on */
  more?: number
  /** Month: the month in sight then; a different month opens as before */
  month?: number
}

/** page → filter → place */
const places = new Map<string, Map<string, Kept>>()
/** web: so many filters are remembered for a page, the one longest not seen goes first. The apps have no browser Back:
 *  the latest one, as ever */
const FILTERS = typeof document === "undefined" ? 1 : 20

/** remember where the page `key` is */
export const keepPlace = (key: string, k: Kept, filters = FILTERS) => {
  const m = places.get(key) ?? new Map<string, Kept>()
  places.set(key, m)
  m.delete(k.sig)
  m.set(k.sig, k)
  if (m.size > filters) m.delete(m.keys().next().value!)
}

/** where the page `key` was, if it was left under the same filter (`sig`) */
export const keptPlace = (key: string, sig: string): Kept | null => places.get(key)?.get(sig) ?? null

/** forget every place (tests; signing out) */
export const forgetPlaces = () => places.clear()
