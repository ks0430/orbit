/** a note's options on phones and in the apps: a sheet from the bottom with a line for each (ui/Sheet). First the status
 *  (To do / Doing / Done, with their words), then the tags, on as many lines as they need (Evelyn: tags
 *  before the actions), then Edit · Copy · Select text · Select notes · Move to today (earlier days) · Delete. What they offer and do is the strip's (ui/NoteTray:
 *  useOptions), which wide screens keep. The picked note stays tinted behind it (NoteRow). */
import { Platform, Pressable, Text, View } from "react-native"
import { useT } from "../lib/lang"
import { STATUS_PHASE } from "../lib/moon"
import { STATUSES, type Note } from "../lib/notes"
import { alpha, mix, sheetTone, softBox, statusOn } from "../lib/themes"
import type { Place } from "../lib/tray"
import { Icon, Phase } from "./Icon"
import { NewTag, Pill, useOptions, type TrayHandlers } from "./NoteTray"
import { Divider, Row, Sheet } from "./Sheet"
import { OnTone, useTheme } from "./ThemeProvider"
import { NO_RING } from "./theme"

/** web: a finger still down from the long press that opened the sheet selects none of its words */
const NO_SELECT = Platform.OS === "web" ? ({ userSelect: "none" } as object) : null

/** `at` = the picked note and where it is drawn (null = closed) */
export function NoteSheet({ at, h, onClose }: { at: { note: Note; place: Place } | null; h: TrayHandlers; onClose: () => void }) {
  const page = useTheme()
  return (
    <Sheet open={!!at} onClose={onClose} typing>
      {/* a new note = a new sheet: its tags in their own order, nothing left over from the last one */}
      {at && <OnTone tone={sheetTone(page)}><Lines key={at.place.key} note={at.note} place={at.place} h={h} /></OnTone>}
    </Sheet>
  )
}

function Lines({ note: saved, place, h }: { note: Note; place: Place; h: TrayHandlers }) {
  const { t, font } = useT()
  const th = useTheme()
  const o = useOptions(saved, h, place)
  const grey = mix(th.ink, th.bg, 0.5), soft = softBox(th)
  return (
    <View {...({ dataSet: { notesheet: "1" } } as object)} accessibilityLabel={t.noteOptions}>
      <View style={NO_SELECT}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t.statusLabel} style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
          {STATUSES.map((s) => {
            const on = o.note.status === s, c = statusOn(s, th)
            return (
              // the chosen one has a line around it; the others are soft boxes (a faint line where a box would not read)
              <Pressable key={s} onPress={() => o.setStatus(s)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={t.status[s]}
                style={({ pressed }) => [{ flex: 1, height: 44, borderRadius: 14, borderWidth: 1.5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, opacity: pressed ? 0.55 : 1 },
                  on ? { borderColor: th.ink } : soft.fill ? { borderColor: "transparent", backgroundColor: soft.fill } : { borderColor: alpha(th.ink, 0.3) }, NO_RING]}>
                <Phase r={6.5} f={STATUS_PHASE[s]} color={on ? c.moon : grey} ring={on ? c.moon : grey} />
                <Text numberOfLines={1} selectable={false} style={font(500, 14.5, { color: on ? th.ink : soft.word })}>{t.status[s]}</Text>
              </Pressable>
            )
          })}
        </View>
      </View>
      {/* taller than they look, so the tags are easy to hit */}
      <View accessibilityLabel={t.tagsLabel} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: -2 }}>
        {o.tags.map((x) => {
          const on = o.tagged(x)
          return (
            <Pressable key={x.toLowerCase()} onPress={() => o.toggle(x)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={x}
              style={({ pressed }) => [{ height: 42, maxWidth: "100%", justifyContent: "center", paddingRight: 8, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Pill tag={x} on={on} big />
            </Pressable>
          )
        })}
        <NewTag o={o} big />
      </View>
      {/* naming a new tag: the actions step aside, so the sheet is small enough to stay above the keyboard and the
          field stays in sight (EV0-122) */}
      {o.fresh == null && <Divider gap={10} />}
      {o.fresh == null && <View style={NO_SELECT}>
        {o.acts.map((a) => (
          <Row key={a.label} height={50} label={a.label} danger={a.danger} onPress={a.go}
            left={<View style={{ width: 36 }}><Icon name={a.icon} size={20} sw={1.5} color={a.danger ? th.danger : th.ink} /></View>} />
        ))}
      </View>}
    </View>
  )
}
