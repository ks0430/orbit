/** web: Cognito's managed login (Google or Apple) returns here with ?code=…; phones finish inside the auth sheet */
import { router } from "expo-router"
import { useEffect, useState } from "react"
import { Text, View } from "react-native"
import { finishRedirect } from "../../lib/google"
import { useT } from "../../lib/lang"
import { useStore } from "../../lib/store"
import { Background } from "../../ui/Background"
import { useTheme } from "../../ui/ThemeProvider"

export default function Callback() {
  const s = useStore()
  const [err, setErr] = useState("")
  const { t, font } = useT()
  const th = useTheme()
  useEffect(() => {
    if (s.mode === "loading") return
    finishRedirect()
      .then(async (t) => {
        if (t) await s.signedIn(t)
        router.replace(t || s.mode === "account" ? "/" : "/login")
      })
      .catch((e) => setErr(e.message))
  }, [s.mode]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Background />
      <Text style={font(400, 15.5, { color: th.sub, lineHeight: 24, padding: 30, textAlign: "center" })}>{err ? t.signInFailed(err) : t.signingIn}</Text>
      {err !== "" && <Text onPress={() => router.replace("/login")} style={font(500, 14, { color: th.ink })}>{t.back}</Text>}
    </View>
  )
}
