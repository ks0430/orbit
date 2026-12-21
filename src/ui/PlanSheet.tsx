/** "Date & repeat": a note's day, its clock time (or any time) and how it comes again. Phones: a sheet from the bottom;
 *  wide screens: a small panel. Day: Today, Tomorrow, the day chosen, or one picked in the small calendar. Time: any
 *  time, or hours and minutes on two steppers (typed or stepped; no native picker). Repeat: never, weekly, monthly, every
 *  3 months, yearly, or every n days / weeks / months. Alert: none, on the day, 1 hour before (with a clock time), 1 day
 *  or 1 week before (lib/alerts; ui/AlertNote says when it rings and holds the email switch). Picking an alert the first
 *  time asks for leave to notify. Nothing is written until Save; Remove takes all of it off. */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, TextInput, useWindowDimensions, View } from "react-native"
import { contrast } from "../lib/colour"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { ALERTS } from "../lib/alerts"
import { permission, type Permission } from "../lib/notify"
import { addDays, dayKey, firstLine, startOfDay, type Alert, type Note, type Repeat } from "../lib/notes"
import { isPlanned, otherOf, otherRepeat, planOf, repeatKind, UNITS, type Plan, type RepeatKind, type Unit } from "../lib/plan"
import { alpha, CARET, inkOn, mix, sheetTone, softBox } from "../lib/themes"
import { AlertNote } from "./AlertNote"
import { Calendar } from "./Calendar"
import { usePhone } from "./compact"
import { Icon } from "./Icon"
import { Popover, Sheet } from "./Sheet"
import { OnTone, useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"
import { KEYBOARD } from "../lib/keyboard"

const hook = (k: string, v: string) => ({ dataSet: { [k]: v } }) as object
const two = (n: number) => String(n).padStart(2, "0")
const KINDS: RepeatKind[] = ["never", "week", "month", "quarter", "year", "other"]
const WIDTH = 392

type Props = {
  /** the note it is for; null = closed */
  note: Note | null
  today: number
  /** the small calendar's dots */
  notes: Note[]
  onClose: () => void
  onSave: (n: Note, p: Plan) => void
  onRemove: (n: Note) => void
}

export function PlanSheet(p: Props) {
  const page = useTheme()
  const phone = usePhone()
  const { width: W, height: H } = useWindowDimensions()
  const body = p.note && <OnTone tone={sheetTone(page)}><Form key={p.note.id} {...p} note={p.note} /></OnTone>
  if (phone) return <Sheet open={!!p.note} onClose={p.onClose} typing>{body}</Sheet>
  return <Popover open={!!p.note} onClose={p.onClose} width={WIDTH} origin="top center" at={{ top: Math.max(48, Math.round(H * 0.1)), left: Math.round((W - WIDTH) / 2) }}>{body}</Popover>
}

function Form({ note, today, notes, onSave, onRemove }: Props & { note: Note }) {
  const { t, lang, font } = useT()
  const th = useTheme()
  const [plan] = useState(() => planOf(note))
  const [day, setDay] = useState(plan.day)
  const [time, setTime] = useState<number | null>(plan.time ?? null)
  const [kind, setKind] = useState<RepeatKind>(() => repeatKind(plan.repeat))
  const [other, setOther] = useState(() => otherOf(plan.repeat))
  const [pick, setPick] = useState(false)
  const [alert, setAlert] = useState<Alert | undefined>(plan.alert)
  const [perm, setPerm] = useState<Permission | null>(null)
  const asked = useRef(false)
  useEffect(() => { if (plan.alert) permission(false, lang).then(setPerm) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  /** an alert picked: the first time, ask for leave to notify (not at app start) */
  const pickAlert = (a: Alert | undefined) => {
    setAlert(a)
    if (a && !asked.current) { asked.current = true; permission(true, lang).then(setPerm) }
  }
  const tomorrow = startOfDay(addDays(today, 1))
  const isToday = dayKey(day) === dayKey(today), isTomorrow = dayKey(day) === dayKey(tomorrow)
  const repeat: Repeat | undefined = kind === "never" ? undefined : kind === "other" ? otherRepeat(other.n, other.unit) : { every: kind }
  const soft = softBox(th)
  // the quiet grey, where it reads well with some to spare (glass is lighter at its top than `bg` says); else nearer the ink
  const quiet = contrast(th.sub, th.bg) >= 5 ? th.sub : mix(th.sub, th.ink, 0.4)
  const label = (s: string) => <Text style={font(500, 11, { color: quiet, letterSpacing: 0.5, textTransform: "uppercase", paddingTop: 16, paddingBottom: 8 })}>{s}</Text>
  const row = { flexDirection: "row", flexWrap: "wrap", gap: 7 } as const
  return (
    <View {...hook("plansheet", note.id)} accessibilityLabel={t.dateRepeat}>
      <Text accessibilityRole="header" style={font(600, 17, { color: th.ink })}>{t.dateRepeat}</Text>
      <Text numberOfLines={1} style={cjk(400, 13.5, { color: quiet, marginTop: 3, lineHeight: 19 })}>{firstLine(note.body) || t.untitled}</Text>

      {label(t.plan.day)}
      <View accessibilityRole="radiogroup" accessibilityLabel={t.plan.day} style={row}>
        <Chip k="today" label={t.today} on={isToday} onPress={() => { setDay(today); setPick(false) }} />
        <Chip k="tomorrow" label={t.tomorrow} on={isTomorrow} onPress={() => { setDay(tomorrow); setPick(false) }} />
        {!isToday && !isTomorrow && <Chip k="current" label={dates.dayBar(lang, day, false)} on onPress={() => setPick((x) => !x)} />}
        <Chip k="pick" label={t.plan.pickDay} open={pick} onPress={() => setPick((x) => !x)} />
      </View>
      {pick && (
        <View {...hook("plancal", "1")} style={{ marginTop: 10, marginHorizontal: -6, paddingHorizontal: 6, paddingTop: 8, borderRadius: 18, borderWidth: 1, borderColor: th.hair }}>
          <Calendar notes={notes} date={day} today={today} span="day" onDay={(d) => { setDay(startOfDay(d)); setPick(false) }} />
        </View>
      )}

      {label(t.plan.time)}
      <View accessibilityRole="radiogroup" accessibilityLabel={t.plan.time} style={row}>
        <Chip k="anytime" label={t.anyTime} on={time == null} onPress={() => { setTime(null); if (alert === "1h") setAlert("day") }} />
        <Chip k="settime" label={time == null ? t.plan.setTime : `${two(Math.floor(time / 60))}:${two(time % 60)}`} on={time != null} onPress={() => setTime((x) => x ?? 9 * 60)} />
      </View>
      {time != null && (
        <View {...hook("plantime", "1")} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
          <Stepper k="hour" label={t.plan.hour} value={Math.floor(time / 60)} max={23} step={1} onChange={(h) => setTime(h * 60 + (time % 60))} />
          <Text style={font(500, 18, { color: quiet, marginTop: -2 })}>:</Text>
          <Stepper k="minute" label={t.plan.minute} value={time % 60} max={59} step={5} onChange={(m) => setTime(Math.floor(time / 60) * 60 + m)} />
        </View>
      )}

      {label(t.plan.repeat)}
      <View accessibilityRole="radiogroup" accessibilityLabel={t.plan.repeat} style={row}>
        {KINDS.map((k) => <Chip key={k} k={k} label={t.plan[k]} on={kind === k} onPress={() => setKind(k)} />)}
      </View>
      {kind === "other" && (
        <View {...hook("planother", "1")} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 }}>
          <Text style={font(400, 14, { color: th.ink })}>{t.plan.every}</Text>
          <Stepper k="n" label={t.plan.every} value={other.n} min={1} max={99} step={1} bare onChange={(n) => setOther({ ...other, n })} />
          <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 6 }}>
            {UNITS.map((u: Unit) => <Chip key={u} k={`unit-${u}`} label={t.plan.unit(u, other.n)} on={other.unit === u} plain onPress={() => setOther({ ...other, unit: u })} />)}
          </View>
        </View>
      )}

      {label(t.alert.label)}
      <View accessibilityRole="radiogroup" accessibilityLabel={t.alert.label} style={row}>
        <Chip k="alert-none" label={t.alert.none} on={!alert} onPress={() => pickAlert(undefined)} />
        {ALERTS.filter((a) => a !== "1h" || time != null).map((a) => <Chip key={a} k={`alert-${a}`} label={t.alert[a]} on={alert === a} onPress={() => pickAlert(a)} />)}
      </View>
      {alert && <AlertNote note={note} plan={{ day, ...(time != null ? { time } : {}), ...(repeat ? { repeat } : {}), alert }} permission={perm} quiet={quiet} />}

      <View style={{ flexDirection: "row", gap: 10, marginTop: 24 }}>
        <Pressable onPress={() => onSave(note, { day, ...(time != null ? { time } : {}), ...(repeat ? { repeat } : {}), ...(alert ? { alert } : {}) })} accessibilityRole="button" {...hook("plansave", "1")}
          style={({ pressed }) => [{ flex: 1, height: 46, borderRadius: 23, backgroundColor: th.ink, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 }, NO_RING]}>
          <Text style={font(500, 14.5, { color: th.bg })}>{t.save}</Text>
        </Pressable>
        {isPlanned(note) && (
          <Pressable onPress={() => onRemove(note)} accessibilityRole="button" {...hook("planremove", "1")}
            style={({ pressed }) => [{ height: 46, paddingHorizontal: 20, borderRadius: 23, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.55 : 1 },
              soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: alpha(th.ink, 0.3) }, NO_RING]}>
            <Text style={font(500, 14.5, { color: th.ink })}>{t.plan.remove}</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

/** a choice: a thin round line around a word; the chosen one is filled, with a tick. `open` = it opened something below
 *  (the calendar); `plain` = no tick (the units) */
function Chip({ k, label, on, onPress, open, plain }: { k: string; label: string; on?: boolean; onPress: () => void; open?: boolean; plain?: boolean }) {
  const th = useTheme()
  const { font } = useT()
  const grey = mix(th.sub, th.bg, 0.2), text = contrast(th.bg, grey) >= 4.5 ? th.bg : inkOn(grey)
  return (
    <Pressable onPress={onPress} accessibilityRole={open == null ? "radio" : "button"} {...(open == null ? { "aria-checked": !!on } : { "aria-expanded": open })} accessibilityLabel={label} {...hook("planchip", k)}
      style={({ pressed }) => [{ height: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 5, opacity: pressed ? 0.55 : 1 },
        on ? { backgroundColor: grey, borderColor: grey } : { borderColor: alpha(th.ink, open ? 0.5 : th.dark ? 0.28 : 0.2) }, NO_RING]}>
      {on && !plain && <View style={{ marginLeft: -3 }}><Icon name="check" size={13} sw={2.6} color={text} /></View>}
      <Text selectable={false} numberOfLines={1} style={font(500, 14, { color: on ? text : th.ink, fontVariant: ["tabular-nums"] })}>{label}</Text>
    </Pressable>
  )
}

/** a number to step down and up (it turns round at its ends), or to type. `bare` = as it is, not two digits */
function Stepper({ k, label, value, min = 0, max, step, onChange, bare }: { k: string; label: string; value: number; min?: number; max: number; step: number; onChange: (v: number) => void; bare?: boolean }) {
  const th = useTheme()
  const { t, font } = useT()
  const span = max - min + 1
  const go = (dir: 1 | -1) => {
    // to the next multiple of the step that way, round the ends
    const next = dir > 0 ? Math.floor(value / step) * step + step : Math.ceil(value / step) * step - step
    onChange(min + ((((next - min) % span) + span) % span))
  }
  const typed = (s: string) => {
    const d = s.replace(/\D/g, "").slice(-2)
    if (!d) return onChange(min)
    const n = Number(d)
    onChange(Math.max(min, n > max ? Number(d.slice(-1)) : n))
  }
  const btn = (dir: 1 | -1, name: string): ReactNode => (
    <Pressable onPress={() => go(dir)} accessibilityRole="button" accessibilityLabel={`${label}: ${name}`} hitSlop={4} {...hook("planstep", `${k}${dir > 0 ? "+" : "-"}`)}
      style={({ pressed }) => [{ width: 38, height: 40, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.45 : 1 }, NO_RING]}>
      {dir > 0 ? <Icon name="plus" size={15} sw={1.8} color={th.ink} /> : <View style={{ width: 11, height: 1.8, borderRadius: 1, backgroundColor: th.ink }} />}
    </Pressable>
  )
  return (
    <View style={{ flexDirection: "row", alignItems: "center", height: 42, borderRadius: 21, borderWidth: 1, borderColor: alpha(th.ink, th.dark ? 0.28 : 0.2) }}>
      {btn(-1, k === "n" ? t.plan.less : t.plan.earlier)}
      {/* (a phone's browser zooms in on a field with smaller letters than 16) */}
      <TextInput {...KEYBOARD} value={bare ? String(value) : two(value)} onChangeText={typed} keyboardType="number-pad" inputMode="numeric" maxLength={3} selectTextOnFocus accessibilityLabel={label} selectionColor={Platform.OS === "web" ? undefined : CARET}
        {...hook("planfield", k)}
        style={[font(600, 17, { color: th.ink, textAlign: "center", fontVariant: ["tabular-nums"] }), { width: 34, height: 40, padding: 0, outlineStyle: "none", backgroundColor: "transparent" } as any]} />
      {btn(1, k === "n" ? t.plan.more : t.plan.later)}
    </View>
  )
}
