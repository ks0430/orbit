import { COGNITO, config } from "./config"

export type Tokens = { access: string; id: string; refresh: string; exp: number; sub: string; email: string; via: "google" | "apple" | "email" | "password" }
/** the Cognito identity provider names (infra/google.sh, infra/apple.sh) */
export type Provider = "Google" | "SignInWithApple"

export function claims(jwt: string): Record<string, any> {
  const p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
  const bin = atob(p + "=".repeat((4 - (p.length % 4)) % 4))
  // UTF-8 without TextDecoder (not on every phone engine)
  return JSON.parse(decodeURIComponent(Array.from(bin, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`).join("")))
}

export function fromResult(r: { AccessToken: string; IdToken: string; RefreshToken?: string; ExpiresIn?: number }, via: Tokens["via"], refresh?: string): Tokens {
  const id = claims(r.IdToken)
  return {
    access: r.AccessToken, id: r.IdToken, refresh: r.RefreshToken ?? refresh ?? "",
    exp: claims(r.AccessToken).exp * 1000, sub: id.sub, email: id.email ?? "", via,
  }
}

/** a call to the Cognito user pool API (no SDK needed) */
export async function cognito<T = any>(action: string, body: object): Promise<T> {
  const r = await fetch(COGNITO, {
    method: "POST",
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": `AWSCognitoIdentityProviderService.${action}` },
    body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    const e = new Error(j.message || `${action} failed (${r.status})`) as Error & { code?: string }
    e.code = String(j.__type || "").split("#").pop()
    throw e
  }
  return j as T
}

export async function refresh(t: Tokens): Promise<Tokens> {
  const r = await cognito("InitiateAuth", { AuthFlow: "REFRESH_TOKEN_AUTH", ClientId: config.clientId, AuthParameters: { REFRESH_TOKEN: t.refresh } })
  return fromResult(r.AuthenticationResult, t.via, t.refresh)
}

/** the hosted (managed login) OAuth endpoints */
export const oauth = {
  authorize: `${config.authDomain}/oauth2/authorize`,
  token: `${config.authDomain}/oauth2/token`,
}

export async function exchangeCode(code: string, redirectUri: string, verifier: string): Promise<Tokens> {
  const body = new URLSearchParams({ grant_type: "authorization_code", client_id: config.clientId, code, redirect_uri: redirectUri, code_verifier: verifier })
  const r = await fetch(oauth.token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error_description || j.error || "sign-in failed")
  // which provider the person came through: Cognito lists it in the ID token
  const idp = claims(j.id_token).identities?.[0]?.providerName
  return fromResult({ AccessToken: j.access_token, IdToken: j.id_token, RefreshToken: j.refresh_token }, idp === "SignInWithApple" ? "apple" : "google")
}
