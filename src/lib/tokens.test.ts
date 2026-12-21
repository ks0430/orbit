import { describe, expect, it } from "vitest"
import { claims, exchangeCode } from "./tokens"

describe("claims", () => {
  it("decodes a JWT payload with non-ASCII text", () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ sub: "abc", name: "念环 Orbit", exp: 1 }))
    const payload = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
    expect(claims(`x.${payload}.y`)).toEqual({ sub: "abc", name: "念环 Orbit", exp: 1 })
  })
})

const jwt = (o: object) => `x.${btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.y`

describe("exchangeCode", () => {
  const sign = async (id: object) => {
    const real = globalThis.fetch
    globalThis.fetch = (async () => ({ ok: true, json: async () => ({ access_token: jwt({ exp: 1 }), id_token: jwt(id), refresh_token: "r" }) })) as any
    try { return await exchangeCode("c", "https://x/auth/callback", "v") } finally { globalThis.fetch = real }
  }
  it("Apple: says Apple, keeps a private relay email, copes with no name", async () => {
    const t = await sign({ sub: "s1", email: "abc@privaterelay.appleid.com", identities: [{ providerName: "SignInWithApple" }] })
    expect(t.via).toBe("apple")
    expect(t.email).toBe("abc@privaterelay.appleid.com")
  })
  it("Google stays Google; no email gives an empty string", async () => {
    expect((await sign({ sub: "s2", email: "a@b.c", identities: [{ providerName: "Google" }] })).via).toBe("google")
    expect((await sign({ sub: "s3" })).email).toBe("")
  })
})
