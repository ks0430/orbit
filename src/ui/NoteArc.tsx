/** How a set of notes grew, as the tag page shows it (and Timeline · All in its List layout): the big number of notes and
 *  "notes · N days", one line from the first note to the last, a hairline, then the notes (oldest first), each with its
 *  day and time above its words, and its pictures and files. `full`: every note in full (its checkboxes tick);
 *  otherwise two lines of each.
 *  With row handlers (All · List, EV0-117) each note does what a note in Day's List does: the long press / swipe opens its
 *  options (phones: ui/NoteSheet; wide: the strip, and Done · Edit · Delete · … under the mouse), swipe right = done,
 *  select mode ticks it. The tag page passes none: its notes stay to read. */
import { memo, type ReactNode } from "react"
import { Text, View } from "react-native"
import Animated from "react-native-reanimated"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { shownAt, stripTrailingTags, type Note } from "../lib/notes"
import { plain, toggleCheck } from "../lib/rich"
import { useStore } from "../lib/store"
import { ASIDE, useDims } from "./compact"
import { OUT, Selectable, SlideIn, StatusMark, type RowHandlers } from "./DayViews"
import { QUIET } from "./hold"
import { Enter } from "./Enter"
import { NoteFiles } from "./Files"
import { Surface } from "./Glass"
import { Hero } from "./Header"
import { SwipeRow, Words } from "./NoteRow"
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

export function NoteArc({ count, unit, line, title, color, shown, full, empty, footer, hook, h }: {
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
  /** the notes can be changed as in Day's List (All · List); none = to read only (the tag page) */ h?: RowHandlers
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
          {shown.map((n) => (h ? <Animated.View key={n.id} exiting={OUT}><ArcRow note={n} full={full} edit={edit} on={on} h={h} /></Animated.View>
            : <ArcRow key={n.id} note={n} full={full} edit={edit} on={on} />))}
          {footer}
        </Surface>
      </Enter>
    </View>
  )
}

/** one note: "16 Dec · 12:40" above its words, then its pictures and files. With `h`: Day List's swipe, long press, mouse
 *  icons and select mode around it */
const ArcRow = memo(function ArcRow({ note: n, full, edit, on, h }: { note: Note; full: boolean; edit: (id: string, body: string) => void; /** the colours on the surface, taken outside it */ on: ReturnType<typeof useOnBox>; h?: RowHandlers }) {
  const { lang } = useT()
  const { short, phone } = useDims()
  const text = stripTrailingTags(n.body)
  const off = !!h?.selected
  const pad = short ? 8 : 11
  const body = (
    <View {...({ dataSet: { arcnote: n.id } } as object)} style={h ? null : { paddingVertical: pad }}>
      {h && n.status ? (
        // a note that can be changed says its status, as in Day's List (a tap: the next one)
        <View {...({ dataSet: { meta: "1" } } as object)} style={{ flexDirection: "row", alignItems: "center", marginBottom: 5 }}>
          <Text {...QUIET} style={[small(on.sub), lang === "zh" && cjk(400, 12)]}>{dates.dayTime(lang, shownAt(n))}</Text>
          <Text {...QUIET} style={small(on.sub, { paddingHorizontal: 5 })}>·</Text>
          <StatusMark status={n.status} tone={on} onPress={off ? undefined : () => h.onStatus(n)} />
        </View>
      ) : <Text style={[small(on.sub, { marginBottom: 5 }), lang === "zh" && cjk(400, 12)]}>{dates.dayTime(lang, shownAt(n))}</Text>}
      {full ? <RichText text={text || n.body} size={15.5} done={n.status === "done"} inert={off} onCheck={off ? undefined : (line) => (h ? h.onCheck(n, line) : edit(n.id, toggleCheck(n.body, line)))} />
        : (text.trim() !== "" || !n.files?.length) && <Text numberOfLines={2} style={cjk(400, 15.5, { color: on.ink, lineHeight: 23.25 })}>{plain(text || n.body)}</Text>}
      {!!n.files?.length && <NoteFiles note={n} tone={on} inert={off} top={text.trim() ? 8 : 2} />}
    </View>
  )
  if (!h) return body
  return (
    <SlideIn on={n.id === h.lastAdded}>
      <Selectable note={n} h={h}>
        <SwipeRow note={n} h={h} place={{ key: n.id }} style={{ paddingVertical: pad }}>
          <Words clip style={{ flex: 1 }} acts={phone ? -8.5 : -6}>{body}</Words>
        </SwipeRow>
      </Selectable>
    </SlideIn>
  )
}, (a, b) => a.note === b.note && a.full === b.full && a.on === b.on && a.edit === b.edit && sameFor(a.note.id, a.h, b.h))

/** All can draw hundreds of notes: a row draws again only when what it shows of the handlers changes for it (its options
 *  opened or closed, select mode, just added), not when another note's options open. The handlers' functions are lasting
 *  (app/index), so a row keeping the older set still calls the page's latest ones */
function sameFor(id: string, x?: RowHandlers, y?: RowHandlers): boolean {
  if (x === y) return true
  if (!x || !y) return false
  return (x.tray === id) === (y.tray === id) && x.reader === y.reader && x.press === y.press
    && (x.selected == null) === (y.selected == null) && (!x.selected || x.selected.has(id) === y.selected!.has(id))
    && (x.lastAdded === id) === (y.lastAdded === id) && (x.flash?.id === id) === (y.flash?.id === id)
}
