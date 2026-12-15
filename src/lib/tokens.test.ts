import { describe, expect, it } from "vitest"
import { claims } from "./tokens"

describe("claims", () => {
  it("decodes a JWT payload with non-ASCII text", () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ sub: "abc", name: "念环 Orbit", exp: 1 }))
    const payload = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
    expect(claims(`x.${payload}.y`)).toEqual({ sub: "abc", name: "念环 Orbit", exp: 1 })
  })
})
