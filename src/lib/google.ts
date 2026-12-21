/** native: Google or Apple through Cognito's managed login, PKCE, back to orbit://auth/callback */
import * as AuthSession from "expo-auth-session"
import Constants from "expo-constants"
import * as WebBrowser from "expo-web-browser"
import { config } from "./config"
import { exchangeCode, oauth, type Provider, type Tokens } from "./tokens"

WebBrowser.maybeCompleteAuthSession()

// "orbit", or "orbit-dev" in the hot-reload dev build (app.config.js), so both apps can be installed side by side
const SCHEME = (Constants.expoConfig?.scheme as string | undefined) ?? "orbit"

export const redirectUri = () => AuthSession.makeRedirectUri({ scheme: SCHEME, path: "auth/callback" })

/** resolves with tokens, or null if the user closed the sheet */
export async function signInWithGoogle(idp: Provider = "Google"): Promise<Tokens | null> {
  const req = new AuthSession.AuthRequest({
    clientId: config.clientId, redirectUri: redirectUri(), scopes: ["openid", "email", "profile"], usePKCE: true,
    extraParams: { identity_provider: idp },
  })
  const res = await req.promptAsync({ authorizationEndpoint: oauth.authorize })
  if (res.type !== "success") return null
  return exchangeCode(res.params.code, redirectUri(), req.codeVerifier!)
}

/** web only: finishing a redirect */
export async function finishRedirect(): Promise<Tokens | null> {
  return null
}
