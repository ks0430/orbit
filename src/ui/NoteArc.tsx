/** How a set of notes grew, as the tag page shows it (and Timeline · All in its List layout): the big number of notes and
 *  "notes · N days", one line from the first note to the last, a hairline, then the notes (oldest first), each with its
 *  day and time above its words, and its pictures and files. `full`: every note in full (its checkboxes tick);
 *  otherwise two lines of each. */
import { memo, type ReactNode } from "react"
import { Text, View } from "react-native"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { shownAt, stripTrailingTags, type Note } from "../lib/notes"
import { plain, toggleCheck } from "../lib/rich"
import { useStore } from "../lib/store"
import { ASIDE, useDims } from "./compact"
import { Enter } from "./Enter"
import { NoteFiles } from "./Files"
import { Surface } from "./Glass"
import { Hero } from "./Header"
import { RichText } from "./RichText"
import { COLUMN_MAX } from "./Screen"
import { Divider } from "./Sheet"
import { useOnBox, useTheme } from "./ThemeProvider"
import { cjk, EDGE, inter, small } from "./theme"

/** the width the words keep to (wide: clear of the element on the right); phones: the whole width */
export function useArcWidth(): number | undefined {
  const th = useTheme()
  const { w, phone, aside } = useDims()
  return phone ? undefined : aside && th.element ? Math.min(w, COLUMN_MAX) - 2 * EDGE - ASIDE : 720
}

export function NoteArc({ count, unit, line, title, color, shown, full, empty, footer, hook }: {
  /** the big number */ count: number
  /** under it: "notes · 3 days" */ unit: string
  /** "From “…” to “…”" */ line: string
  /** phones: the big title beside the number (the tag's name); without one the number stands as on wide screens */
  title?: string; color?: string
  /** the notes drawn */ shown: Note[]
  full: boolean
  /** said when there are none */ empty: string
  /** under the notes, on their surface ("Show all", "Show more") */ footer?: ReactNode
  /** web: data-arc="<hook>" (the browser checks) */ hook?: string
}) {
  const { font } = useT()
  const th = useTheme(), on = useOnBox() // `on`: what stands on the Surface (Classic: a box)
  const { phone, short } = useDims()
  const edit = useStore().edit // stable: a row draws again only when its note changes
  return (
    <View {...(hook ? ({ dataSet: { arc: hook } } as object) : null)}>
      {phone && title != null ? <Hero title={title} color={color} number={String(count)} unit={unit} /> : (
        <>
          <Text {...({ dataSet: { arccount: String(count) } } as object)} style={inter(th.classic ? 200 : 600, 72, { color: th.ink, letterSpacing: -3.2, lineHeight: 76, marginTop: 18 })}>{count}</Text>
          <Text {...({ dataSet: { arcunit: "1" } } as object)} style={font(400, 14, { color: th.sub, marginTop: 5 })}>{unit}</Text>
        </>
      )}
      <Enter dy={8} duration={260} layer={false} style={{ marginTop: short ? 14 : 22 }}>
        {line !== "" && <Text {...({ dataSet: { arcline: "1" } } as object)} style={cjk(400, 15.5, { color: th.sub, lineHeight: 23.25 })}>{line}</Text>}
        <Divider gap={short ? 12 : 16} />
        <Surface pad={10}>
          {shown.length === 0 && <Text style={cjk(400, 15.5, { color: on.sub, paddingVertical: 8 })}>{empty}</Text>}
          {shown.map((n) => <ArcRow key={n.id} note={n} full={full} edit={edit} on={on} />)}
          {footer}
        </Surface>
      </Enter>
    </View>
  )
}

/** one note: "16 Dec · 12:40" above its words, then its pictures and files */
const ArcRow = memo(function ArcRow({ note: n, full, edit, on }: { note: Note; full: boolean; edit: (id: string, body: string) => void; /** the colours on the surface, taken outside it */ on: ReturnType<typeof useOnBox> }) {
  const { lang } = useT()
  const { short } = useDims()
  const text = stripTrailingTags(n.body)
  return (
    <View {...({ dataSet: { arcnote: n.id } } as object)} style={{ paddingVertical: short ? 8 : 11 }}>
      <Text style={[small(on.sub, { marginBottom: 5 }), lang === "zh" && cjk(400, 12)]}>{dates.dayTime(lang, shownAt(n))}</Text>
      {full ? <RichText text={text || n.body} size={15.5} done={n.status === "done"} onCheck={(line) => edit(n.id, toggleCheck(n.body, line))} />
        : (text.trim() !== "" || !n.files?.length) && <Text numberOfLines={2} style={cjk(400, 15.5, { color: on.ink, lineHeight: 23.25 })}>{plain(text || n.body)}</Text>}
      {!!n.files?.length && <NoteFiles note={n} tone={on} top={text.trim() ? 8 : 2} />}
    </View>
  )
})
