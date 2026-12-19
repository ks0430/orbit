/** a note that was moved to another day: the quiet "from Mon 14 Dec" it keeps, the lines of its history under it, and the
 *  trace it leaves on the day it came from. Small grey words, no boxes, no colour. */
import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { dayKey, hhmm, historyOf, movedFrom, shownAt, stripTrailingTags, type Note, type Trace } from "../lib/notes"
import { plain } from "../lib/rich"
import { mix, type Tone } from "../lib/themes"
import { SOLID } from "./hold"
import { Icon } from "./Icon"
import { useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"

const SIZE = 12
/** the words of a trace: softer than the times and labels beside them */
const faded = (on: Tone) => mix(on.sub, on.bg, 0.42)

/** the quiet line a note keeps under its words (it goes on the line of the status and the tags). `label` = what it says:
 *  a small star for an important one, the repeat ("⟳ Every 3 months") and the clock time of one that was given them
 *  (lib/plan), and for a moved note "↩ from Mon 14 Dec", which opens and closes `lines`, its history. Both null for a note
 *  with none of these. `off` = select mode: nothing to tap */
export function useOrigin(note: Note, tone?: Tone, off?: boolean): { label: ReactNode; lines: ReactNode } {
  const { t, lang, font } = useT()
  const th = useTheme()
  const [open, setOpen] = useState(false)
  const origin = movedFrom(note)
  if (origin == null && !note.star && !note.repeat && !note.timed && !note.alert) return { label: null, lines: null }
  const on = tone ?? th
  const quiet = font(400, SIZE, { color: on.sub, lineHeight: 15, letterSpacing: 0.24, fontVariant: ["tabular-nums"] })
  const planned = (note.star || note.repeat || note.timed || note.alert) && (
    <View {...({ dataSet: { planline: note.id } } as object)} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {note.star && <View accessibilityLabel={t.important} {...({ dataSet: { star: note.id } } as object)}><Icon name="starOn" size={12} sw={1.4} color={on.ink} /></View>}
      {note.repeat && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="repeat" size={12} sw={1.7} color={on.sub} />
          <Text selectable={false} numberOfLines={1} style={quiet}>{t.repeatLine(note.repeat)}</Text>
        </View>
      )}
      {note.timed && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="clock" size={12} sw={1.7} color={on.sub} />
          <Text selectable={false} numberOfLines={1} style={quiet}>{hhmm(shownAt(note))}</Text>
        </View>
      )}
      {note.alert && (
        <View accessibilityLabel={t.alert.short(note.alert)} {...({ dataSet: { alertmark: note.alert } } as object)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="bell" size={12} sw={1.7} color={on.sub} />
          <Text selectable={false} numberOfLines={1} style={quiet}>{t.alert[note.alert]}</Text>
        </View>
      )}
    </View>
  )
  if (origin == null) return { label: planned, lines: null }
  const text = t.fromDay(dates.dayBar(lang, origin, false))
  const row = { flexDirection: "row", alignItems: "center", gap: 4 } as const
  const words = (
    <>
      <Icon name="undo" size={12} sw={1.7} color={on.sub} />
      <Text selectable={false} numberOfLines={1} style={font(400, SIZE, { color: on.sub, lineHeight: 15, letterSpacing: 0.24 })}>{text}</Text>
      {open && !off && <View style={{ transform: [{ rotate: "180deg" }] }}><Icon name="down" size={11} color={on.sub} /></View>}
    </>
  )
  const from = off ? <View style={row}>{words}</View> : (
    <Pressable onPress={() => setOpen((x) => !x)} hitSlop={{ top: 8, bottom: 8, left: 6, right: 10 }} accessibilityRole="button" aria-expanded={open} accessibilityLabel={`${text}, ${t.noteHistory}`}
      {...SOLID} {...({ dataSet: { from: note.id } } as object)} style={({ pressed }) => [row, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>{words}</Pressable>
  )
  const label = planned ? <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4 }}>{planned}{from}</View> : from
  return { label, lines: open && !off ? <History note={note} on={on} /> : null }
}

/** day · time · what, one line each; the day once per group of lines, today as "Today". An earlier move names its day
 *  the short way ("Moved to 16 Dec": the weekday stands at the start of the line already) */
function History({ note, on }: { note: Note; on: Tone }) {
  const { t, lang, font } = useT()
  const today = dayKey(Date.now())
  const day = (x: number) => (dayKey(x) === today ? t.today : dates.dayBar(lang, x, false))
  const cell = font(400, SIZE, { color: on.sub, lineHeight: 20, letterSpacing: 0.24, fontVariant: ["tabular-nums"] })
  return (
    <View accessibilityLabel={t.noteHistory} {...({ dataSet: { history: note.id } } as object)} style={{ marginTop: 6 }}>
      {historyOf(note).map((l, i) => (
        <View key={i} style={{ flexDirection: "row" }}>
          <Text numberOfLines={1} style={[cell, { width: lang === "zh" ? 100 : 88, flexShrink: 0 }]}>{l.day ? day(l.t) : ""}</Text>
          <Text style={[cell, { width: 46, flexShrink: 0 }]}>{hhmm(l.t)}</Text>
          <Text style={[cell, { flexShrink: 1 }, l.k === "move" && l.here && { color: on.ink }]}>
            {l.k === "written" ? t.history.written : l.k === "status" ? (l.s ? t.status[l.s] : t.history.noStatus) : l.here ? t.history.movedHere : t.movedTo(dates.dayMonth(lang, l.t))}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** the first line of the note with words, as plain text */
const firstLine = (n: Note) => plain(stripTrailingTags(n.body)).split("\n").map((l) => l.trim()).find(Boolean) ?? n.body.trim()

/** "Moved to Tue 15 Dec" / "Moved to today": where the note is now */
export function useTraceLabel(): (x: Trace) => string {
  const { t, lang } = useT()
  return (x) => (dayKey(x.to) === dayKey(Date.now()) ? t.movedToToday : t.movedTo(dates.dayBar(lang, x.to, false)))
}

/** what a trace says: the note's first line in a soft grey (one line), and under it where the note went */
export function TraceWords({ trace, size = 15.5, tone }: { trace: Trace; size?: number; tone?: Tone }) {
  const { font } = useT()
  const th = useTheme()
  const label = useTraceLabel()
  const on = tone ?? th
  return (
    <>
      <Text numberOfLines={1} selectable={false} style={cjk(400, size, { color: faded(on), lineHeight: size * 1.5 })}>{firstLine(trace.note)}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
        <Icon name="toDay" size={13} sw={1.6} color={on.sub} />
        <Text numberOfLines={1} selectable={false} style={font(400, SIZE, { color: on.sub, lineHeight: 16, letterSpacing: 0.24, flexShrink: 1 })}>{label(trace)}</Text>
      </View>
    </>
  )
}

/** a trace is a link to the day the note is on now; not a note (no swipe, no tray, nothing to select) */
export function TracePress({ trace, onPress, off, style, children }: { trace: Trace; onPress: (x: Trace) => void; /** select mode */ off?: boolean; style?: object; children: ReactNode }) {
  const label = `${firstLine(trace.note).slice(0, 60)}, ${useTraceLabel()(trace)}`
  if (off) return <View {...({ dataSet: { trace: trace.note.id } } as object)} style={style}>{children}</View>
  return (
    <Pressable onPress={() => onPress(trace)} accessibilityRole="link" accessibilityLabel={label} {...({ dataSet: { trace: trace.note.id } } as object)}
      style={({ pressed }) => [style, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>{children}</Pressable>
  )
}

/** Chat: a trace is one quiet centred line between the bubbles */
export function TraceLine({ trace, onPress, off, tone, soft }: { trace: Trace; onPress: (x: Trace) => void; off?: boolean; tone?: Tone; /** on a photo: a soft pill behind it, like the times */ soft?: string }) {
  const th = useTheme()
  const on = tone ?? th
  const label = useTraceLabel()
  const text = cjk(400, SIZE, { color: on.sub, lineHeight: 16 }) // one font for the whole line (the note's words are often Chinese)
  return (
    <TracePress trace={trace} onPress={onPress} off={off}
      style={{ alignSelf: "center", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 5, marginVertical: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, ...(soft ? { backgroundColor: soft } : {}) }}>
      <Icon name="toDay" size={13} sw={1.6} color={on.sub} />
      <Text numberOfLines={1} selectable={false} style={[cjk(400, SIZE, { color: faded(on), lineHeight: 16 }), { flexShrink: 1 }]}>{firstLine(trace.note)}</Text>
      <Text numberOfLines={1} selectable={false} style={[text, { flexShrink: 0 }]}>· {label(trace)}</Text>
    </TracePress>
  )
}
