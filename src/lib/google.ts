/** native: Google through Cognito's managed login, PKCE, back to orbit://auth/callback */
import * as AuthSession from "expo-auth-session"
import * as WebBrowser from "expo-web-browser"
import { config } from "./config"
import { exchangeCode, oauth, type Tokens } from "./tokens"

WebBrowser.maybeCompleteAuthSession()

export const redirectUri = () => AuthSession.makeRedirectUri({ scheme: "orbit", path: "auth/callback" })

/** resolves with tokens, or null if the user closed the sheet */
export async function signInWithGoogle(): Promise<Tokens | null> {
  const req = new AuthSession.AuthRequest({
    clientId: config.clientId, redirectUri: redirectUri(), scopes: ["openid", "email", "profile"], usePKCE: true,
    extraParams: { identity_provider: "Google" },
  })
  const res = await req.promptAsync({ authorizationEndpoint: oauth.authorize })
  if (res.type !== "success") return null
  return exchangeCode(res.params.code, redirectUri(), req.codeVerifier!)
}

/** web only: finishing a redirect */
export async function finishRedirect(): Promise<Tokens | null> {
  return null
}
