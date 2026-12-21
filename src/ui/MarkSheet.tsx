/** a day's marks (lib/marks): make one, change it, take it away, and cross the day off (or back). Phones: a sheet from the
 *  bottom; wide screens: a small panel. Opened from a day in Month (a long press; web: a right-click or "Mark" under the
 *  mouse), a mark itself (Month, Week, Day), the day panel's "+" on phones and the date's calendar.
 *  The form: the day and how far it is ("in 6 days"), Icons | Emoji (a line icon, or an emoji: a few to tap, any other
 *  typed), the name, a colour (the first green unless another is picked), Until (the last day: a band across the days),
 *  Every year; then Save, Cross off, Remove. Nothing is written until Save; crossing off is at once. */
import { useState, type ReactNode } from "react"
import { Platform, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { fromToday, isLineIcon, lastDay, MARK_EMOJI, MARK_GREEN, MARK_ICONS, MAX_MARK_NAME, oneEmoji, type DayMark } from "../lib/marks"
import { dayKey, newId, parseDayKey, TAG_COLORS } from "../lib/notes"
import { useStore } from "../lib/store"
import { alpha, CARET, sheetTone, softBox } from "../lib/themes"
import { Calendar } from "./Calendar"
import { usePhone } from "./compact"
import { Icon } from "./Icon"
import { MarkGlyph } from "./MarkGlyph"
import { Popover, Sheet } from "./Sheet"
import { Swatches } from "./TagColorPicker"
import { OnTone, useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"
import { cjk, NO_RING } from "./theme"
import { KEYBOARD } from "../lib/keyboard"

const hook = (k: string, v: string) => ({ dataSet: { [k]: v } }) as object
const WIDTH = 404

/** what is open: a day, and the mark on it to change (none = a new one) */
export type MarkAt = { day: number; id?: string | null }

export function MarkSheet({ at, onClose, onOpen }: { at: MarkAt | null; onClose: () => void; /** another of the day's marks picked in it */ onOpen: (at: MarkAt) => void }) {
  const page = useTheme()
  const phone = usePhone()
  const { width: W, height: H } = useWindowDimensions()
  const body = at && <OnTone tone={sheetTone(page)}><Form key={`${at.day}-${at.id ?? "new"}`} at={at} onClose={onClose} onOpen={onOpen} /></OnTone>
  if (phone) return <Sheet open={!!at} onClose={onClose} typing>{body}</Sheet>
  return <Popover open={!!at} onClose={onClose} width={WIDTH} origin="top center" at={{ top: Math.max(40, Math.round(H * 0.08)), left: Math.round((W - WIDTH) / 2) }}>{body}</Popover>
}

function Form({ at, onClose, onOpen }: { at: MarkAt; onClose: () => void; onOpen: (at: MarkAt) => void }) {
  const phone = usePhone()
  const s = useStore()
  const toast = useToast()
  const { t, lang, font } = useT()
  const th = useTheme()
  const key = dayKey(at.day), todayKey = dayKey(Date.now())
  const was = at.id ? s.marks.find((m) => m.id === at.id) : undefined
  const [tab, setTab] = useState<"icons" | "emoji">(() => (was && !isLineIcon(was.icon) ? "emoji" : "icons"))
  const [icon, setIcon] = useState(was?.icon ?? "flag")
  const [name, setName] = useState(was?.name ?? "")
  const [color, setColor] = useState<string | undefined>(was?.color)
  const from = was?.from ?? key
  const [to, setTo] = useState<string | undefined>(was?.to)
  const [yearly, setYearly] = useState(!!was?.yearly)
  const [pick, setPick] = useState(false)
  const [typed, setTyped] = useState("")
  const crossed = s.isCrossed(key)
  const soft = softBox(th)
  const quiet = th.sub
  const end = to && to > from ? to : undefined
  const tint = color ?? MARK_GREEN
  const label = (x: string) => <Text style={font(500, 11, { color: quiet, letterSpacing: 0.5, textTransform: "uppercase", paddingTop: 14, paddingBottom: 8 })}>{x}</Text>
  const save = () => {
    const m: DayMark = { id: was?.id ?? newId(), name: name.trim(), icon, from, updated: Date.now(), ...(color ? { color } : {}), ...(end ? { to: end } : {}), ...(yearly ? { yearly: true } : {}) }
    onClose()
    toast(t.marks.saved, s.putMark(m))
  }
  const others = s.marks.filter((m) => m.id !== at.id && (m.from === key || (key >= m.from && key <= lastDay(m))))
  const n = fromToday(key, todayKey)
  return (
    <View {...hook("marksheet", at.id ?? "new")}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text accessibilityRole="header" numberOfLines={1} style={font(600, 17, { color: th.ink, flexShrink: 1 })}>{dates.dayBar(lang, at.day, false)}</Text>
        <Text numberOfLines={1} style={font(400, 13, { color: quiet, marginTop: 2 })}>{t.marks.when(n)}</Text>
        <View style={{ flex: 1 }} />
        <Tabs value={tab} onChange={setTab} />
      </View>
      {/* the day's other marks: change one of them instead */}
      {others.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
          {others.map((m) => <MarkChip key={m.id} mark={m} onPress={() => onOpen({ day: at.day, id: m.id })} />)}
        </View>
      )}

      {tab === "icons" ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={t.marks.icons} {...hook("markicons", "1")} style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12, marginHorizontal: -2 }}>
          {MARK_ICONS.map((k) => <Cell key={k} k={k} on={icon === k} onPress={() => setIcon(k)}><MarkGlyph icon={k} size={22} color={th.ink} sw={1.5} /></Cell>)}
        </View>
      ) : (
        <View {...hook("markemoji", "1")}>
          <View accessibilityRole="radiogroup" accessibilityLabel={t.marks.emoji} style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 12, marginHorizontal: -2 }}>
            {MARK_EMOJI.map((e) => <Cell key={e} k={e} on={icon === e} eight onPress={() => setIcon(e)}><MarkGlyph icon={e} size={24} color={th.ink} /></Cell>)}
          </View>
          <TextInput {...KEYBOARD} value={typed} placeholder={t.marks.typeEmoji} placeholderTextColor={quiet} selectionColor={Platform.OS === "web" ? undefined : CARET} {...hook("markemojifield", "1")}
            onChangeText={(v) => { const e = oneEmoji(v); setTyped(e ?? v.slice(-4)); if (e) setIcon(e) }}
            style={[cjk(400, 16, { color: th.ink }), { height: 40, marginTop: 8, paddingHorizontal: 14, borderRadius: 20, outlineStyle: "none" } as any, soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: th.hair }]} />
        </View>
      )}

      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, height: 46, paddingHorizontal: 14, borderRadius: 23, ...(soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: th.hair }) }}>
        <MarkGlyph icon={icon} size={18} color={tint} sw={1.7} />
        <TextInput {...KEYBOARD} value={name} onChangeText={(v) => setName(v.slice(0, MAX_MARK_NAME))} placeholder={t.marks.namePlaceholder} placeholderTextColor={quiet} accessibilityLabel={t.marks.name}
          autoFocus={!was && !phone} /* phones: the keyboard would cover the icons */ returnKeyType="done" onSubmitEditing={save} selectionColor={Platform.OS === "web" ? undefined : CARET} {...hook("markname", "1")}
          style={[cjk(400, 16, { color: th.ink, flex: 1, minWidth: 0 }), { height: 44, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
      </View>

      {label(t.marks.colour)}
      <Swatches items={[{ c: undefined, name: t.marks.defaultGreen }, ...TAG_COLORS.filter((c) => c !== MARK_GREEN).map((c) => ({ c, name: t.colourNames[TAG_COLORS.indexOf(c)] }))]}
        fallback={MARK_GREEN} current={color} onPick={setColor} size={26} label={(x) => `${t.marks.colour}: ${x}`}
        preview={(hex) => <MarkGlyph icon={icon} size={20} color={hex} sw={1.7} />} />

      <View style={{ height: 1, backgroundColor: th.hair, marginTop: 16 }} />
      <Pressable onPress={() => setPick((x) => !x)} accessibilityRole="button" aria-expanded={pick} {...hook("markuntil", end ?? "same")}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: 46, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Text style={font(400, 15, { color: th.ink })}>{t.marks.until}</Text>
        <View style={{ flex: 1 }} />
        <Text style={font(400, 14, { color: quiet, marginRight: 4 })}>{end ? dates.dayBar(lang, parseDayKey(end)!, false) : t.marks.sameDay}</Text>
        <Icon name={pick ? "down" : "chev"} size={13} sw={1.8} color={quiet} />
      </Pressable>
      {pick && (
        <View {...hook("markcal", "1")} style={{ marginBottom: 6, marginHorizontal: -6, paddingHorizontal: 6, paddingTop: 8, borderRadius: 18, borderWidth: 1, borderColor: th.hair }}>
          <Calendar notes={[]} date={parseDayKey(end ?? from)!} today={parseDayKey(todayKey)!} span="day" onDay={(d) => { const k = dayKey(d); setTo(k > from ? k : undefined); setPick(false) }} />
          {end && <Pressable onPress={() => { setTo(undefined); setPick(false) }} accessibilityRole="button" style={({ pressed }) => [{ alignSelf: "center", paddingVertical: 8, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={font(500, 13.5, { color: th.ink })}>{t.marks.sameDay}</Text>
          </Pressable>}
        </View>
      )}
      <Toggle k="markyearly" label={t.marks.everyYear} on={yearly} onChange={setYearly} />

      <View style={{ flexDirection: "row", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <Pressable onPress={save} accessibilityRole="button" {...hook("marksave", "1")}
          style={({ pressed }) => [{ flexGrow: 1, minWidth: 96, height: 44, borderRadius: 22, backgroundColor: th.ink, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 }, NO_RING]}>
          <Text style={font(500, 14.5, { color: th.bg })}>{t.save}</Text>
        </Pressable>
        <Pressable onPress={() => { toast(crossed ? t.marks.uncrossed : t.marks.crossed, s.toggleCrossed(key)) }} accessibilityRole="button" aria-pressed={crossed} {...hook("markcross", crossed ? "on" : "off")}
          style={({ pressed }) => [{ height: 44, paddingHorizontal: 16, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 7, opacity: pressed ? 0.55 : 1 },
            soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: alpha(th.ink, 0.3) }, crossed && { borderWidth: 1.4, borderColor: th.ink }, NO_RING]}>
          <CrossGlyph color={th.ink} />
          <Text style={font(500, 14, { color: th.ink })}>{crossed ? t.marks.uncross : t.marks.crossOff}</Text>
        </Pressable>
        {was && (
          <Pressable onPress={() => { onClose(); toast(t.marks.removed, s.removeMark(was.id)) }} accessibilityRole="button" {...hook("markremove", "1")}
            style={({ pressed }) => [{ height: 44, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.55 : 1 }, NO_RING]}>
            <Icon name="trash" size={15} sw={1.6} color={th.danger} />
            <Text style={font(500, 14, { color: th.danger })}>{t.marks.remove}</Text>
          </Pressable>
        )}
      </View>
      <Toggle k="markcrosspast" label={t.marks.crossPast} on={s.crossPast} onChange={s.setCrossPast} small />
    </View>
  )
}


/** the cross-off mark: a ring with a line through it */
export function CrossGlyph({ color, size = 15 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: size * 0.7, height: size * 0.7, borderRadius: size, borderWidth: 1.5, borderColor: color }} />
      <View style={{ position: "absolute", left: 0, right: 0, top: size / 2 - 0.75, height: 1.5, borderRadius: 1, backgroundColor: color }} />
    </View>
  )
}

function Tabs({ value, onChange }: { value: "icons" | "emoji"; onChange: (v: "icons" | "emoji") => void }) {
  const { t, font } = useT()
  const th = useTheme()
  const soft = softBox(th)
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", padding: 3, borderRadius: 17, backgroundColor: soft.fill ?? alpha(th.ink, 0.06) }}>
      {(["icons", "emoji"] as const).map((k) => (
        <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" aria-selected={value === k} {...hook("marktab", k)}
          style={[{ height: 28, paddingHorizontal: 12, borderRadius: 14, justifyContent: "center" }, value === k && { backgroundColor: th.bg, boxShadow: "0px 1px 3px rgba(0,0,0,0.10)" }, NO_RING]}>
          <Text style={font(500, 12.5, { color: value === k ? th.ink : th.sub })}>{t.marks[k]}</Text>
        </Pressable>
      ))}
    </View>
  )
}

function Cell({ k, on, onPress, children, eight }: { k: string; on: boolean; onPress: () => void; children: ReactNode; eight?: boolean }) {
  const th = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" aria-checked={on} accessibilityLabel={k} {...hook("markpick", k)}
      style={({ pressed }) => [{ width: `${100 / (eight ? 8 : 7)}%`, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <View style={[{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }, on && { borderWidth: 1.5, borderColor: th.ink }]}>{children}</View>
    </Pressable>
  )
}

function Toggle({ k, label, on, onChange, small }: { k: string; label: string; on: boolean; onChange: (v: boolean) => void; small?: boolean }) {
  const { font } = useT()
  const th = useTheme()
  return (
    <Pressable onPress={() => onChange(!on)} accessibilityRole="switch" aria-checked={on} accessibilityLabel={label} {...hook(k, on ? "on" : "off")}
      style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: small ? 40 : 46, marginTop: small ? 10 : 0, opacity: pressed ? 0.6 : 1 }, NO_RING]}>
      <Text style={font(400, small ? 13 : 15, { color: small ? th.sub : th.ink, flex: 1 })}>{label}</Text>
      <View style={{ width: small ? 34 : 40, height: small ? 20 : 24, borderRadius: 12, padding: 2, backgroundColor: on ? th.ink : alpha(th.ink, 0.18), alignItems: on ? "flex-end" : "flex-start" }}>
        <View style={{ width: small ? 16 : 20, height: small ? 16 : 20, borderRadius: 10, backgroundColor: on ? th.bg : "#FFFFFF" }} />
      </View>
    </Pressable>
  )
}

/** a mark as a small pill: its icon and name ("· to 3 Jan" for several days) */
export function MarkChip({ mark: m, onPress, faded }: { mark: DayMark; onPress: () => void; faded?: boolean }) {
  const { t, lang, font } = useT()
  const th = useTheme()
  const soft = softBox(th)
  const end = lastDay(m)
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t.marks.edit(m.name)} {...hook("markchip", m.id)}
      style={({ pressed }) => [{ height: 32, paddingHorizontal: 11, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%", opacity: pressed ? 0.55 : 1 },
        soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: th.hair }, NO_RING]}>
      <MarkGlyph icon={m.icon} size={15} color={faded ? th.sub : m.color ?? MARK_GREEN} sw={1.7} faded={faded} />
      <Text numberOfLines={1} style={cjk(500, 13, { color: faded ? th.sub : th.ink, flexShrink: 1 })}>{m.name || "·"}{end !== m.from ? ` · ${t.marks.to(dates.dayMonth(lang, parseDayKey(end)!))}` : ""}</Text>
    </Pressable>
  )
}
