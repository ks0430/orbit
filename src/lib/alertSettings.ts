/**
 * "Email me reminders": the account's switch for the reminder emails (api/alerts.py), and whether the address can be
 * written to yet (in the SES sandbox it has to be confirmed once). Kept on the server (GET/POST /settings), which also
 * learns the device's time zone and the app's language from here (the email's 9:00 and its words).
 * The demo keeps it in this page only; notes on this device only have no emails.
 */
import { useCallback, useEffect, useState } from "react"
import { config } from "./config"
import { filesSession } from "./fileLinks"
import type { Lang } from "./i18n"

export type EmailState = "verified" | "pending" | "none" | "unknown"
/** `sent` = the confirmation mail was asked for from here */
export type Known = { kind: "ready" | "demo"; on: boolean; email: EmailState; sent?: boolean }
export type EmailAlerts = { kind: "loading" | "local" | "fail" } | Known

let cached: Known | null = null
let demo: Known = { kind: "demo", on: true, email: "verified" }

/** the account is gone (lib/store deleteAccount): what was known of its switch goes with it */
export function forgetEmailAlerts() { cached = null }

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined } catch { return undefined } }

async function call(body: Record<string, unknown>): Promise<Known> {
  const token = await filesSession.token() // the signed-in account's access token (lib/store)
  if (!token) throw new Error("auth")
  const r = await fetch(`${config.api}/settings`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`settings ${r.status}`)
  const s: { emailAlerts: boolean; email: EmailState } = await r.json()
  return { kind: "ready", on: s.emailAlerts !== false, email: s.email ?? "unknown" }
}

/** the switch as it stands (asked for once per app start; the time zone and language go along), and its hands */
export function useEmailAlerts(lang: Lang, show: boolean) {
  const mode = filesSession.mode
  const [s, setS] = useState<EmailAlerts>(() => (mode === "demo" ? demo : mode !== "account" ? { kind: "local" } : cached ?? { kind: "loading" }))
  useEffect(() => {
    if (!show || mode !== "account" || cached) return
    let live = true
    call({ lang, ...(zone() ? { tz: zone() } : {}) })
      .then((x) => { cached = x; if (live) setS(x) })
      .catch(() => live && setS({ kind: "fail" }))
    return () => { live = false }
  }, [show, mode, lang])
  const set = useCallback((patch: { on?: boolean; verify?: boolean }) => {
    if (mode === "demo") {
      demo = { ...demo, ...(patch.on != null ? { on: patch.on } : {}) }
      return setS(demo)
    }
    if (mode !== "account") return
    setS((x) => (x.kind === "ready" && patch.on != null ? { ...(x as Known), on: patch.on } : x))
    call({ ...(patch.on != null ? { emailAlerts: patch.on } : {}), ...(patch.verify ? { verify: true } : {}), lang })
      .then((x) => { const k: Known = { ...x, sent: patch.verify ? true : cached?.sent }; cached = k; setS(k) })
      .catch(() => setS({ kind: "fail" }))
  }, [mode, lang])
  return [s, set] as const
}
