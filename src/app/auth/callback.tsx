/** web: Cognito's managed login (Google) returns here with ?code=…; phones finish inside the auth sheet */
import { router } from "expo-router"
import { useEffect, useState } from "react"
import { Text, View } from "react-native"
import { finishRedirect } from "../../lib/google"
import { useStore } from "../../lib/store"
import { Background } from "../../ui/Background"
import { C, inter } from "../../ui/theme"

export default function Callback() {
  const s = useStore()
  const [err, setErr] = useState("")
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
      <Text style={inter(300, 15, { color: C.sub, padding: 30, textAlign: "center" })}>{err ? `Sign-in failed: ${err}` : "Signing in…"}</Text>
      {err !== "" && <Text onPress={() => router.replace("/login")} style={inter(500, 14, { color: C.text })}>Back</Text>}
    </View>
  )
}
