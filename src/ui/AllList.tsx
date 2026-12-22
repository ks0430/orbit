/** Timeline · All in its List layout (EV0-116): every note through the filter as the tag page shows a tag's notes
 *  (ui/NoteArc): the number of them and "notes · N days" (· the filter's tags), "From “…” to “…”", then each note in
 *  full, oldest first. All can hold hundreds of notes: the first CHUNK draw, the next ones as the page nears its end
 *  (`ctl.more()`, called from the page's scroller) or with "Show more". `ctl.toEnd()`: every note is drawn (a note just
 *  written lands at the end, the page scrolls to it). With `h` (EV0-117) the notes can be changed as in Day's List. */
import { memo, useImperativeHandle, useMemo, useState, type Ref } from "react"
import { Pressable, Text } from "react-native"
import { useT } from "../lib/lang"
import { arcLine, dayKey, shownAt, type Note } from "../lib/notes"
import { hook } from "./CalendarViews"
import type { RowHandlers } from "./DayViews"
import { NoteArc } from "./NoteArc"
import { useOnBox, useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"

/** so many notes draw at first, and so many more each time */
export const LIST_CHUNK = 40
/** `shown`: how many notes are drawn (EV0-119: kept with the page's place) */
export type AllListHandle = { more: () => void; toEnd: () => void; shown: () => number }

/** memo'd as Day's layouts are: the page draws again on every frame the keyboard moves (EV0-111) */
export const AllList = memo(function AllList({ notes, tags, empty, ctl, h, start }: {
  /** every note there is (not the deleted ones), already through the filter, oldest first */
  notes: Note[]
  /** the filter's tags: named after the number of days */
  tags: string[]
  /** what to say when there is nothing */
  empty: string
  ctl?: Ref<AllListHandle>
  /** the notes' handlers (Day List's): their options, editing, select mode */
  h?: RowHandlers
  /** so many notes drawn from the first frame (EV0-119: back on the page, as many as were drawn when it was left) */
  start?: number
}) {
  const { t, lang, font } = useT()
  const th = useTheme(), on = useOnBox()
  const [shown, setShown] = useState(() => Math.max(LIST_CHUNK, start ?? 0))
  const more = () => setShown((x) => (x < notes.length ? x + LIST_CHUNK : x))
  // toEnd: Infinity, so the note being written now (not in `notes` yet) is drawn as well
  useImperativeHandle(ctl, () => ({ more, toEnd: () => setShown(Infinity), shown: () => Math.min(shown, notes.length) }), [notes.length, shown]) // eslint-disable-line react-hooks/exhaustive-deps
  const days = useMemo(() => new Set(notes.map((n) => dayKey(shownAt(n)))).size, [notes])
  const line = useMemo(() => arcLine(notes, lang), [notes, lang])
  const part = useMemo(() => notes.slice(0, shown), [notes, shown])
  if (!notes.length) return <Text {...hook({ allempty: "1" })} style={cjk(400, 15.5, { color: th.sub, lineHeight: 24, paddingVertical: 11 })}>{empty}</Text>
  const named = tags.map((x) => x.replace(/^#/, ""))
  const unit = t.notesDays(notes.length, days) + (named.length ? ` · ${named.join(", ")}` : "")
  const left = notes.length - part.length
  return (
    <NoteArc hook="all" h={h} count={notes.length} unit={unit} line={line} shown={part} full empty={empty}
      footer={left > 0 && (
        <Pressable onPress={more} accessibilityRole="button" {...hook({ allmore: "list" })} style={({ pressed }) => [{ paddingVertical: 11, alignSelf: "flex-start", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(400, 13, { color: on.sub })}>{t.showMoreRows} · {left}</Text>
        </Pressable>
      )} />
  )
})
