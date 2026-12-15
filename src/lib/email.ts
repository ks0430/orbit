/** passwordless sign-in: an email with a one-time code (Cognito USER_AUTH + EMAIL_OTP) */
import * as Crypto from "expo-crypto"
import { config } from "./config"
import { cognito, fromResult, type Tokens } from "./tokens"

export type EmailStep = { email: string; session: string; kind: "signup" | "otp" }

const randomPassword = () => {
  const a = Crypto.getRandomValues(new Uint8Array(24))
  return `Ob1!${Array.from(a, (x) => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 56]).join("")}`
}

async function otp(email: string): Promise<EmailStep> {
  const r = await cognito("InitiateAuth", {
    AuthFlow: "USER_AUTH", ClientId: config.clientId, AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: "EMAIL_OTP" },
  })
  if (r.ChallengeName !== "EMAIL_OTP") throw new Error("Email codes are not available for this account")
  return { email, session: r.Session, kind: "otp" }
}

/** sends the code: a sign-up confirmation for a new address, a sign-in code otherwise */
export async function sendCode(email: string): Promise<EmailStep> {
  email = email.trim().toLowerCase()
  const signUp = (Password?: string) =>
    cognito("SignUp", { ClientId: config.clientId, Username: email, ...(Password ? { Password } : {}), UserAttributes: [{ Name: "email", Value: email }] })
  try {
    let r
    try {
      r = await signUp()
    } catch (e: any) {
      // pools that still need a password at sign-up: give it one nobody knows
      if (e.code === "InvalidParameterException" || e.code === "InvalidPasswordException") r = await signUp(randomPassword())
      else throw e
    }
    if (r.UserConfirmed) return otp(email)
    return { email, session: r.Session ?? "", kind: "signup" }
  } catch (e: any) {
    if (e.code === "UsernameExistsException") return otp(email)
    throw e
  }
}

export async function verifyCode(step: EmailStep, code: string): Promise<Tokens> {
  code = code.trim()
  if (step.kind === "signup") {
    const c = await cognito("ConfirmSignUp", { ClientId: config.clientId, Username: step.email, ConfirmationCode: code, ...(step.session ? { Session: step.session } : {}) })
    if (c.Session) {
      const r = await cognito("InitiateAuth", { AuthFlow: "USER_AUTH", ClientId: config.clientId, AuthParameters: { USERNAME: step.email }, Session: c.Session })
      if (r.AuthenticationResult) return fromResult(r.AuthenticationResult, "email")
    }
    throw Object.assign(new Error("Confirmed. Send a new code to sign in."), { code: "Confirmed" })
  }
  const r = await cognito("RespondToAuthChallenge", {
    ChallengeName: "EMAIL_OTP", ClientId: config.clientId, Session: step.session,
    ChallengeResponses: { USERNAME: step.email, EMAIL_OTP_CODE: code },
  })
  if (!r.AuthenticationResult) throw new Error("That code didn't work")
  return fromResult(r.AuthenticationResult, "email")
}
