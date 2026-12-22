/** Timeline · All in its List layout (EV0-116): every note through the filter as the tag page shows a tag's notes
 *  (ui/NoteArc): the number of them and "notes · N days" (· the filter's tags), "From “…” to “…”", then each note in
 *  full, oldest first. All can hold hundreds of notes: the first CHUNK draw, the next ones as the page nears its end
 *  (`ctl.more()`, called from the page's scroller) or with "Show more". */
import { useImperativeHandle, useMemo, useState, type Ref } from "react"
import { Pressable, Text } from "react-native"
import { useT } from "../lib/lang"
import { arcLine, dayKey, shownAt, type Note } from "../lib/notes"
import { hook } from "./CalendarViews"
import { NoteArc } from "./NoteArc"
import { useOnBox, useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"

/** so many notes draw at first, and so many more each time */
export const LIST_CHUNK = 40
export type AllListHandle = { more: () => void }

export function AllList({ notes, tags, empty, ctl }: {
  /** every note there is (not the deleted ones), already through the filter, oldest first */
  notes: Note[]
  /** the filter's tags: named after the number of days */
  tags: string[]
  /** what to say when there is nothing */
  empty: string
  ctl?: Ref<AllListHandle>
}) {
  const { t, lang, font } = useT()
  const th = useTheme(), on = useOnBox()
  const [shown, setShown] = useState(LIST_CHUNK)
  const more = () => setShown((x) => (x < notes.length ? x + LIST_CHUNK : x))
  useImperativeHandle(ctl, () => ({ more }), [notes.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const days = useMemo(() => new Set(notes.map((n) => dayKey(shownAt(n)))).size, [notes])
  const line = useMemo(() => arcLine(notes, lang), [notes, lang])
  const part = useMemo(() => notes.slice(0, shown), [notes, shown])
  if (!notes.length) return <Text {...hook({ allempty: "1" })} style={cjk(400, 15.5, { color: th.sub, lineHeight: 24, paddingVertical: 11 })}>{empty}</Text>
  const named = tags.map((x) => x.replace(/^#/, ""))
  const unit = t.notesDays(notes.length, days) + (named.length ? ` · ${named.join(", ")}` : "")
  const left = notes.length - part.length
  return (
    <NoteArc hook="all" count={notes.length} unit={unit} line={line} shown={part} full empty={empty}
      footer={left > 0 && (
        <Pressable onPress={more} accessibilityRole="button" {...hook({ allmore: "list" })} style={({ pressed }) => [{ paddingVertical: 11, alignSelf: "flex-start", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(400, 13, { color: on.sub })}>{t.showMoreRows} · {left}</Text>
        </Pressable>
      )} />
  )
}
