/** web: Google or Apple through Cognito's managed login with a full-page redirect (popups are unreliable on phones) */
import { config } from "./config"
import { exchangeCode, oauth, type Provider, type Tokens } from "./tokens"

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")

export const redirectUri = () => `${location.origin}/auth/callback`

export async function signInWithGoogle(idp: Provider = "Google"): Promise<Tokens | null> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)))
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))
  sessionStorage.setItem("orbit.pkce", JSON.stringify({ verifier, state }))
  const q = new URLSearchParams({
    response_type: "code", client_id: config.clientId, redirect_uri: redirectUri(), scope: "openid email profile",
    identity_provider: idp, code_challenge: challenge, code_challenge_method: "S256", state,
  })
  location.assign(`${oauth.authorize}?${q}`)
  return new Promise(() => {}) // the page is leaving
}

/** on /auth/callback: swap the code for tokens */
export async function finishRedirect(): Promise<Tokens | null> {
  const p = new URLSearchParams(location.search)
  const saved = JSON.parse(sessionStorage.getItem("orbit.pkce") || "null")
  sessionStorage.removeItem("orbit.pkce")
  if (p.get("error")) throw new Error(p.get("error_description") || p.get("error") || "sign-in failed")
  const code = p.get("code")
  if (!code || !saved || saved.state !== p.get("state")) return null
  return exchangeCode(code, redirectUri(), saved.verifier)
}
