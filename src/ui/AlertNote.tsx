/** Under the sheet's ALERT row (ui/PlanSheet): when the alert will ring ("Rings Mon 21 Dec, 09:00", and why 9:00 for a
 *  note without a time), a word when the phone or browser does not allow notifications, and the account's switch
 *  "Email me reminders" (lib/alertSettings), with whether the address has been confirmed yet. */
import { Platform, Pressable, Text, View } from "react-native"
import { ringsOn } from "../lib/alerts"
import { useEmailAlerts, type EmailAlerts, type Known } from "../lib/alertSettings"
import { useT } from "../lib/lang"
import type { Permission } from "../lib/notify"
import { withPlan, type Plan } from "../lib/plan"
import type { Note } from "../lib/notes"
import { alpha } from "../lib/themes"
import { useTheme } from "./ThemeProvider"
import { NO_RING } from "./theme"

const hook = (k: string, v: string) => ({ dataSet: { [k]: v } }) as object

export function AlertNote({ note, plan, permission, quiet }: { note: Note; plan: Plan; permission: Permission | null; quiet: string }) {
  const { t, lang, font } = useT()
  const th = useTheme()
  const a = t.alert
  const now = Date.now()
  const when = ringsOn(withPlan(note, plan, now), now, lang)
  const line = (s: string, k: string) => <Text {...hook("alertline", k)} style={font(400, 12.5, { color: quiet, lineHeight: 17 })}>{s}</Text>
  const [mail, setMail] = useEmailAlerts(lang, true)
  return (
    <View {...hook("alertnote", "1")} style={{ marginTop: 10, gap: 3 }}>
      {line(when ? a.rings(when) : a.passed, when ? "when" : "passed")}
      {plan.time == null && line(a.morning, "morning")}
      {permission === "denied" && line(Platform.OS === "web" ? a.blockedWeb : a.blocked, "blocked")}
      <EmailRow s={mail} set={setMail} quiet={quiet} ink={th.ink} track={th.ring} knob={th.page} knobOn={th.inverse.ink} hair={alpha(th.ink, 0.1)} font={font} />
    </View>
  )
}

function EmailRow({ s, set, quiet, ink, track, knob, knobOn, hair, font }: {
  s: EmailAlerts; set: (p: { on?: boolean; verify?: boolean }) => void; quiet: string; ink: string; track: string; knob: string; knobOn: string; hair: string; font: ReturnType<typeof useT>["font"]
}) {
  const { t } = useT()
  const a = t.alert
  const k = s.kind === "ready" || s.kind === "demo" ? (s as Known) : null
  const ready = !!k
  const on = !!k?.on
  const sub = s.kind === "local" ? a.emailLocal : s.kind === "fail" ? a.emailFail : !k ? " " : !k.on ? a.emailOff
    : k.email === "pending" ? (k.sent ? a.emailSent : a.emailPending) : k.email === "none" ? a.emailNone : a.emailOn
  return (
    <View {...hook("emailrow", k ? (k.on ? k.email : "off") : s.kind)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: hair }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={font(500, 14, { color: ink })}>{a.email}</Text>
        <Text style={font(400, 12.5, { color: quiet, marginTop: 2, lineHeight: 17 })}>{sub}</Text>
        {k?.on && k.email === "none" && (
          <Pressable onPress={() => set({ verify: true })} accessibilityRole="button" {...hook("emailverify", "1")} hitSlop={6}
            style={({ pressed }) => [{ alignSelf: "flex-start", marginTop: 4, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={font(500, 13, { color: ink, textDecorationLine: "underline" })}>{a.emailSend}</Text>
          </Pressable>
        )}
      </View>
      {ready && (
        <Pressable onPress={() => set({ on: !on })} accessibilityRole="switch" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={a.email} hitSlop={10}
          {...hook("emailswitch", on ? "on" : "off")}
          style={[{ width: 44, height: 26, borderRadius: 13, padding: 3, backgroundColor: on ? ink : track, alignItems: on ? "flex-end" : "flex-start" }, NO_RING]}>
          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: on ? knobOn : knob }} />
        </Pressable>
      )}
    </View>
  )
}
