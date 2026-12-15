/** sign in: Google first (Cognito managed login), an email code second, or this device only */
import { router } from "expo-router"
import { useState } from "react"
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native"
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { config } from "../lib/config"
import { sendCode, verifyCode, type EmailStep } from "../lib/email"
import { signInWithGoogle } from "../lib/google"
import { useStore } from "../lib/store"
import { Glass } from "../ui/Glass"
import { Icon } from "../ui/Icon"
import { Screen } from "../ui/Screen"
import { C, cjk, inter, T } from "../ui/theme"

export default function Login() {
  const s = useStore()
  const insets = useSafeAreaInsets()
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [step, setStep] = useState<EmailStep | null>(null)
  const [showEmail, setShowEmail] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr("")
    try {
      await f()
    } catch (e: any) {
      setErr(e?.message || "Something went wrong")
    } finally {
      setBusy(false)
    }
  }
  const done = () => router.replace("/")
  const google = () => run(async () => {
    if (!config.google) throw new Error("Google sign-in is being set up. Use an email code for now.")
    const t = await signInWithGoogle()
    if (t) { await s.signedIn(t); done() }
  })
  const send = () => run(async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error("Enter your email address")
    setStep(await sendCode(email))
  })
  const verify = () => run(async () => {
    if (!step) return
    try {
      const t = await verifyCode(step, code)
      await s.signedIn(t)
      done()
    } catch (e: any) {
      if (e.code === "Confirmed") { setCode(""); setStep(await sendCode(step.email)); throw new Error("Email confirmed. We sent a new code to sign in.") }
      throw e
    }
  })

  return (
    <Screen orbs={[{ dark: true, right: -120, top: -70, size: 280 }, { left: -100, top: 470, size: 260 }]}>
      <View style={{ flex: 1, paddingHorizontal: 26, paddingTop: insets.top + 120, paddingBottom: insets.bottom + 30 }}>
        <Animated.View entering={FadeInDown.springify().damping(16)}>
          <Text style={cjk(700, 14, { color: C.text, letterSpacing: 0.3 })}>念环</Text>
          <Text style={T.big}>Orbit</Text>
          <Text style={inter(300, 14, { color: C.sub, marginTop: 6 })}>Little thoughts, gathered by time.</Text>
        </Animated.View>
        <View style={{ flex: 1 }} />
        <Animated.View entering={FadeInDown.delay(120).springify().damping(16)} style={{ gap: 12 }}>
          {!showEmail ? (
            <>
              <Pill dark onPress={google} disabled={busy}>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}><Icon name="google" size={14} /></View>
                <Text style={inter(500, 15, { color: "#fff" })}>Continue with Google</Text>
              </Pill>
              <Pill onPress={() => setShowEmail(true)} disabled={busy}>
                <Icon name="mail" size={16} color={C.text} />
                <Text style={inter(500, 15, { color: C.text })}>Email me a code</Text>
              </Pill>
            </>
          ) : (
            <Animated.View entering={FadeIn} style={{ gap: 12 }}>
              <Glass radius={29} style={{ height: 58, paddingHorizontal: 22, justifyContent: "center" }}>
                {step ? (
                  <TextInput value={code} onChangeText={setCode} placeholder={`Code sent to ${step.email}`} placeholderTextColor={C.faint} keyboardType="number-pad"
                    autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus onSubmitEditing={verify}
                    style={[inter(400, 16, { color: C.text, letterSpacing: 2 }), { outlineStyle: "none" } as any]} />
                ) : (
                  <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.faint} keyboardType="email-address"
                    autoCapitalize="none" autoComplete="email" autoFocus onSubmitEditing={send}
                    style={[inter(400, 16, { color: C.text }), { outlineStyle: "none" } as any]} />
                )}
              </Glass>
              <Pill dark onPress={step ? verify : send} disabled={busy}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={inter(500, 15, { color: "#fff" })}>{step ? "Sign in" : "Send code"}</Text>}
              </Pill>
              <Text onPress={() => { setShowEmail(false); setStep(null); setCode(""); setErr("") }} style={inter(400, 13, { color: C.sub, textAlign: "center", padding: 6 })}>Back</Text>
            </Animated.View>
          )}
          {err !== "" && <Text style={inter(400, 13, { color: "#8a2a33", textAlign: "center" })}>{err}</Text>}
          {!showEmail && (
            <Text onPress={async () => { await s.useLocal(); done() }} style={inter(400, 13, { color: C.sub, textAlign: "center", padding: 8 })}>
              Use on this device only
            </Text>
          )}
        </Animated.View>
      </View>
    </Screen>
  )
}

function Pill({ children, onPress, dark, disabled }: { children: React.ReactNode; onPress: () => void; dark?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }], opacity: disabled ? 0.7 : 1 })}>
      <Glass dark={dark} radius={29} style={{ height: 58, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>{children}</Glass>
    </Pressable>
  )
}
