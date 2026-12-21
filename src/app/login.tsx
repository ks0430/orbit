/** sign in: Apple or Google first (Cognito managed login), an email code second, or this device only */
import { router } from "expo-router"
import { Enter } from "../ui/Enter"
import { useState } from "react"
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import Svg, { Path } from "react-native-svg"
import Animated, { FadeIn } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { config } from "../lib/config"
import { sendCode, verifyCode, type EmailStep } from "../lib/email"
import { signInWithGoogle } from "../lib/google"
import { translateError } from "../lib/i18n"
import { useT } from "../lib/lang"
import { useStore } from "../lib/store"
import { CARET } from "../lib/themes"
import { useDims } from "../ui/compact"
import { ElementAt } from "../ui/Element"
import { Glass, Panel } from "../ui/Glass"
import { COLUMN_MAX, Screen } from "../ui/Screen"
import { useTheme } from "../ui/ThemeProvider"
import { cjk, inter, NO_RING } from "../ui/theme"
import { KEYBOARD } from "../lib/keyboard"

export default function Login() {
  const s = useStore()
  const insets = useSafeAreaInsets()
  const { t, lang, font } = useT()
  const th = useTheme()
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [step, setStep] = useState<EmailStep | null>(null)
  const [showEmail, setShowEmail] = useState(false)
  const [busy, setBusy] = useState(false)
  const [via, setVia] = useState<"apple" | "google" | null>(null) // which button shows the spinner
  const [err, setErr] = useState("")

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr("")
    try {
      await f()
    } catch (e: any) {
      setErr(translateError(lang, e?.message || t.errors.generic))
    } finally {
      setBusy(false)
    }
  }
  const done = () => router.replace("/")
  const google = () => { setVia("google"); return run(async () => {
    if (!config.google) throw new Error(t.errors.googleSetup)
    const tok = await signInWithGoogle()
    if (tok) { await s.signedIn(tok); done() }
  }) }
  const apple = () => { setVia("apple"); return run(async () => {
    const tok = await signInWithGoogle("SignInWithApple")
    if (tok) { await s.signedIn(tok); done() }
  }) }
  const send = () => run(async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error(t.errors.enterEmail)
    setStep(await sendCode(email))
  })
  const verify = () => run(async () => {
    if (!step) return
    try {
      const t = await verifyCode(step, code)
      await s.signedIn(t)
      done()
    } catch (e: any) {
      if (e.code === "Confirmed") { setCode(""); setStep(await sendCode(step.email)); throw new Error(t.errors.confirmedNewCode) }
      throw e
    }
  })

  const reset = () => { setShowEmail(false); setStep(null); setCode(""); setErr("") }
  // phones: the element fills the top, the words and buttons sit at the bottom; wide: side by side
  const { w, h, phone } = useDims()
  const colW = Math.min(w, COLUMN_MAX)
  const strongInk = th.classic?.own ? th.classic.smoke.ink : th.inverse.ink // on the main button
  const k = phone ? Math.min((3.33 * w) / 340, h * 0.0049) : 4
  const input = (extra?: object) => [inter(400, 17, { color: th.ink }), { height: 46, padding: 0, outlineStyle: "none", backgroundColor: "transparent", borderBottomWidth: 1.5, borderBottomColor: th.ink, ...extra } as any]

  return (
    <Screen balls="login">
      {/* phones: smaller while typing an email or code, so the words above the keyboard never sit on it */}
      {(!phone || h > 480) && <Enter key={String(phone && showEmail)} duration={520} scale={0.97} style={StyleSheet.absoluteFill}><ElementAt cx={phone ? w / 2 : colW * 0.69} cy={phone ? h * (showEmail ? 0.12 : 0.27) : h * 0.46} k={phone && showEmail ? k * 0.45 : k} /></Enter>}
      <View style={{ flex: 1, justifyContent: phone ? "flex-end" : "center", paddingHorizontal: 28, paddingBottom: phone ? insets.bottom + (h < 700 ? 22 : 40) : 0 }}>
        <View style={phone ? (th.classic ? { flex: 1, paddingTop: insets.top + (showEmail ? 48 : Math.min(120, h * 0.14)) } : null) : { width: 340, marginBottom: h * 0.06 }}>
          <Enter dy={10} duration={260}>
            <Text style={(lang === "zh" ? cjk : inter)(!th.classic ? 600 : lang === "zh" ? 300 : 200, th.classic ? 46 : 38, { color: th.ink, letterSpacing: lang === "zh" ? 0 : -1.14, lineHeight: th.classic ? 54 : 46 })}>{t.appName}</Text>
            <Text style={font(400, 15, { color: th.sub, marginTop: 8, lineHeight: 22.5 })}>{t.tagline}</Text>
          </Enter>
          <Enter delay={100} dy={10} duration={260} style={{ marginTop: phone && th.classic ? "auto" : h < 700 ? 24 : 34 }}>
            {!showEmail ? (
              <>
                <AppleButton label={t.apple} onPress={apple} disabled={busy} busy={busy && via === "apple"} />
                <View style={{ height: 12 }} />
                <Pill onPress={google} disabled={busy}>
                  {busy && via === "google" ? <ActivityIndicator color={strongInk} /> : <Text style={font(500, 15.5, { color: strongInk })}>{t.google}</Text>}
                </Pill>
                {th.classic ? <View style={{ marginTop: 12 }}><Pill light onPress={() => { setErr(""); setShowEmail(true) }} disabled={busy}><Text style={font(500, 15, { color: th.classic.panel.ink })}>{t.emailCode}</Text></Pill></View>
                  : <Link strong label={t.emailCode} onPress={() => { setErr(""); setShowEmail(true) }} />}
                <Link label={t.deviceOnly} onPress={async () => { await s.useLocal(); done() }} />
              </>
            ) : (
              <Animated.View entering={FadeIn.duration(220)}>
                {step ? (
                  <>
                    <Text style={font(400, 13, { color: th.sub })}>{t.codeSentTo(step.email)}</Text>
                    <TextInput {...KEYBOARD} key="code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus onSubmitEditing={verify}
                      accessibilityLabel={t.codeSentTo(step.email)} selectionColor={caret} style={input({ letterSpacing: 5, fontSize: 22 })} />
                  </>
                ) : (
                  <TextInput {...KEYBOARD} key="email" value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={th.sub} keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoFocus onSubmitEditing={send}
                    accessibilityLabel={t.errors.enterEmail} selectionColor={caret} style={input()} />
                )}
                <View style={{ height: 20 }} />
                <Pill onPress={step ? verify : send} disabled={busy}>
                  {busy ? <ActivityIndicator color={strongInk} /> : <Text style={font(500, 15.5, { color: strongInk })}>{step ? t.signIn : t.sendCode}</Text>}
                </Pill>
                <Link label={t.back} onPress={reset} />
              </Animated.View>
            )}
            {err !== "" && <Text accessibilityRole="alert" style={font(400, 13.5, { color: th.danger, textAlign: "center", marginTop: 12, lineHeight: 19 })}>{err}</Text>}
          </Enter>
        </View>
      </View>
    </Screen>
  )
}

const caret = Platform.OS === "web" ? undefined : CARET

function Pill({ children, onPress, disabled, light }: { children: React.ReactNode; onPress: () => void; disabled?: boolean; /** Classic: the white one */ light?: boolean }) {
  const { inverse, classic, dark } = useTheme()
  if (classic) {
    const strong = classic.own ? classic.smoke.dark : !dark // with the boxes in a colour of their own: what stands out from them
    const box = { radius: 29, style: { height: 58, alignItems: "center", justifyContent: "center" } } as const
    return (
      <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [{ opacity: disabled ? 0.7 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, NO_RING]}>
        {light ? <Panel {...box}>{children}</Panel> : <Glass dark={strong} {...box}>{children}</Glass>}
      </Pressable>
    )
  }
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={({ pressed }) => [{ height: 52, borderRadius: 26, backgroundColor: inverse.bg, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.7 : pressed ? 0.85 : 1 }, NO_RING]}>{children}</Pressable>
  )
}
/** Apple's own look (Human Interface Guidelines): black with a white logo on light looks, white on dark ones, never tinted */
function AppleButton({ label, onPress, disabled, busy }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  const { dark, classic } = useTheme()
  const { font } = useT()
  const bg = dark ? "#fff" : "#000"
  const ink = dark ? "#000" : "#fff"
  const h = classic ? 58 : 52
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} {...({ dataSet: { signin: "apple" } } as object)}
      style={({ pressed }) => [{ height: h, borderRadius: h / 2, backgroundColor: bg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, opacity: disabled && !busy ? 0.7 : pressed ? 0.85 : 1, transform: [{ scale: classic && pressed ? 0.97 : 1 }] }, NO_RING]}>
      {busy ? <ActivityIndicator color={ink} /> : <>
        <Svg width={17} height={17} viewBox="0 0 24 24" style={{ marginTop: -2 }}>
          <Path fill={ink} d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
        </Svg>
        <Text style={font(500, 15.5, { color: ink })}>{label}</Text>
      </>}
    </Pressable>
  )
}
function Link({ label, onPress, strong }: { label: string; onPress: () => void; strong?: boolean }) {
  const { font } = useT()
  const t = useTheme()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ alignSelf: "center", paddingHorizontal: 16, paddingTop: strong ? 19 : 8, paddingBottom: 8, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={font(strong ? 500 : 400, strong ? 14 : 13.5, { color: strong ? t.ink : t.sub })}>{label}</Text>
    </Pressable>
  )
}
