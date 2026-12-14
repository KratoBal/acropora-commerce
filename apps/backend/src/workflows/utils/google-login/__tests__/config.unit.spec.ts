import { readFileSync } from "node:fs"
import { join } from "node:path"

import {
  googleAuthCustomerMethods,
  googleAuthKeys,
  googleAuthModules,
  googleAuthState,
} from "../config"

const KEYS = {
  ACROPORA_GOOGLE_LOGIN: "on",
  GOOGLE_AUTH_CLIENT_ID: "client-id.apps.googleusercontent.invalid",
  GOOGLE_AUTH_CLIENT_SECRET: "secret-not-real",
  GOOGLE_AUTH_CALLBACK_URL: "https://shop.example.invalid/hu/auth/google/callback",
}

/**
 * A GOOGLE-BELEPES KONFIGJA (card 28d69de0). MI PIROSIT: ha kulcs nelkul (vagy csak egy-ketto kulccsal) barmi bekerulne a konfigba (egy dobo provider megallitana az auth modult, az admin belepesevel egyutt); ha a modul-bejegyzesbol
 * kiesne az emailpass (a jelszavas belepes es az admin belepes megszunne); ha a vevo modszerei nem nevezne mindkettot; ha a konfig nem a segedfuggvenyeken at kapna a Google-t.
 */
describe("the Google auth config", () => {
  it("without all three keys it is off and adds nothing", () => {
    for (const env of [
      {},
      { GOOGLE_AUTH_CLIENT_ID: "x" },
      { GOOGLE_AUTH_CLIENT_ID: "x", GOOGLE_AUTH_CLIENT_SECRET: "y" },
      { ...KEYS, GOOGLE_AUTH_CLIENT_SECRET: "  " },
    ]) {
      expect(googleAuthKeys(env)).toBeNull()
      expect(googleAuthState(env)).toBe("off")
      expect(googleAuthModules(env)).toEqual([])
      expect(googleAuthCustomerMethods(env)).toBeNull()
    }
  })

  it("the keys ALONE do not switch it on: without the explicit ACROPORA_GOOGLE_LOGIN=on (default off) nothing is added, whatever the keys say (barracuda's pre-launch list 3.2)", () => {
    const { ACROPORA_GOOGLE_LOGIN: _kapcsolo, ...csakKulcsok } = KEYS
    void _kapcsolo
    for (const env of [
      csakKulcsok,
      { ...KEYS, ACROPORA_GOOGLE_LOGIN: "" },
      { ...KEYS, ACROPORA_GOOGLE_LOGIN: "true" },
      { ...KEYS, ACROPORA_GOOGLE_LOGIN: "1" },
      { ...KEYS, ACROPORA_GOOGLE_LOGIN: "ON" },
      { ...KEYS, ACROPORA_GOOGLE_LOGIN: "off" },
    ]) {
      expect(googleAuthKeys(env)).toBeNull()
      expect(googleAuthState(env)).toBe("off")
      expect(googleAuthModules(env)).toEqual([])
      expect(googleAuthCustomerMethods(env)).toBeNull()
    }
  })

  it("the switch alone, without the keys, adds nothing either", () => {
    expect(googleAuthState({ ACROPORA_GOOGLE_LOGIN: "on" })).toBe("off")
    expect(googleAuthModules({ ACROPORA_GOOGLE_LOGIN: "on" })).toEqual([])
  })

  it("with the three keys: the auth module lists emailpass AND google, the customer's methods name both", () => {
    expect(googleAuthState(KEYS)).toBe("on")
    const [modul] = googleAuthModules(KEYS)
    expect(modul.resolve).toBe("@medusajs/medusa/auth")
    const providers = modul.options.providers
    expect(providers.map((p) => p.id)).toEqual(["emailpass", "google"])
    expect(providers[1].options).toEqual({
      clientId: KEYS.GOOGLE_AUTH_CLIENT_ID,
      clientSecret: KEYS.GOOGLE_AUTH_CLIENT_SECRET,
      callbackUrl: KEYS.GOOGLE_AUTH_CALLBACK_URL,
    })
    expect(googleAuthCustomerMethods(KEYS)).toEqual(["emailpass", "google"])
  })

  it("the callback falls back to the storefront's own page on the shop's https address, and to nothing otherwise", () => {
    const base = {
      ACROPORA_GOOGLE_LOGIN: "on",
      GOOGLE_AUTH_CLIENT_ID: "a",
      GOOGLE_AUTH_CLIENT_SECRET: "b",
    }
    expect(googleAuthKeys({ ...base, ACROPORA_STOREFRONT_URL: "https://shop.example.invalid/x" })?.callbackUrl).toBe(
      "https://shop.example.invalid/hu/auth/google/callback"
    )
    expect(googleAuthKeys({ ...base, ACROPORA_STOREFRONT_URL: "http://shop.example.invalid" })).toBeNull()
    expect(googleAuthKeys({ ...base, ACROPORA_STOREFRONT_URL: "nem-cim" })).toBeNull()
    expect(googleAuthKeys({ ...base, GOOGLE_AUTH_CALLBACK_URL: "https://mas.example.invalid/cb", ACROPORA_STOREFRONT_URL: "https://shop.example.invalid" })?.callbackUrl).toBe("https://mas.example.invalid/cb")
  })

  it("the shop's config takes the Google parts from these helpers only", () => {
    const config = readFileSync(join(__dirname, "../../../../../medusa-config.ts"), "utf-8")
    expect(config).toMatch(/\.\.\.googleAuthModules\(\)/)
    expect(config).toMatch(/googleAuthCustomerMethods\(\)/)
    expect(config).not.toMatch(/auth-google/)
  })
})
