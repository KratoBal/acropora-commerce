import { describe, expect, it } from "vitest"

import {
  googleAllapotOlvas,
  googleAllapotSzoveg,
  googleCim,
  googleCimAllapota,
  googleKimenet,
  googleKozegE,
  googleLinkCimzett,
  googleVisszahivasCim,
  googleVisszahivasParams,
} from "./google-login"

const STATE = "a".repeat(64)

/**
 * A GOOGLE-BELEPES KIRAKAT-OLDALI SEGEDEI (card 28d69de0, 2. szelet). MI PIROSIT: ha idegen szegmensre (nem `hu` / `en-hu`) indulna belepes; ha a visszahivas cime nem a Google kliensben felvett alak; ha a Google cime nem a sajat
 * https cime (egy masik hoszt, `http:`, `accounts.google.com.evil.example`); ha egy ervenytelen suti-allapot ervenyes lenne; ha a backend allapota rossz vevo-kimenetre kepzodik le (a `confirmation_sent` bejelentkeztetne).
 */
describe("a Google-belépés segédei", () => {
  it("only hu and en-hu may start a sign-in", () => {
    expect(googleKozegE("hu")).toBe(true)
    expect(googleKozegE("en-hu")).toBe(true)
    for (const rossz of ["de-hu", "en", "", "HU", undefined, 5, "hu/"])
      expect(googleKozegE(rossz)).toBe(false)
  })

  it("the callback address is the base, the segment and the fixed path", () => {
    expect(googleVisszahivasCim("https://shop-staging.acropora.hu", "hu")).toBe(
      "https://shop-staging.acropora.hu/hu/auth/google/callback",
    )
    expect(googleVisszahivasCim("https://acropora.hu/", "en-hu")).toBe(
      "https://acropora.hu/en-hu/auth/google/callback",
    )
  })

  it("only Google's own https address is followed", () => {
    expect(
      googleCim("https://accounts.google.com/o/oauth2/v2/auth?state=x"),
    ).toContain("accounts.google.com")
    for (const rossz of [
      "http://accounts.google.com/o/oauth2/v2/auth",
      "https://accounts.google.com.evil.example/o",
      "https://evil.example/accounts.google.com",
      "javascript:alert(1)",
      "not a url",
      null,
      42,
    ])
      expect(googleCim(rossz)).toBeNull()
  })

  it("the state is read from Google's address", () => {
    expect(
      googleCimAllapota(
        `https://accounts.google.com/o/oauth2/v2/auth?state=${STATE}&x=1`,
      ),
    ).toBe(STATE)
    expect(
      googleCimAllapota("https://accounts.google.com/o/oauth2/v2/auth"),
    ).toBeNull()
  })

  it("the cookie state round-trips, and anything invalid reads as none", () => {
    const ok = { state: STATE, mod: "belepes", kozeg: "hu" } as const
    expect(googleAllapotOlvas(googleAllapotSzoveg(ok))).toEqual(ok)
    expect(googleAllapotOlvas(undefined)).toBeNull()
    expect(googleAllapotOlvas("nem json")).toBeNull()
    expect(
      googleAllapotOlvas(JSON.stringify({ ...ok, mod: "torles" })),
    ).toBeNull()
    expect(
      googleAllapotOlvas(JSON.stringify({ ...ok, kozeg: "de-hu" })),
    ).toBeNull()
    expect(
      googleAllapotOlvas(JSON.stringify({ ...ok, state: "rovid" })),
    ).toBeNull()
    expect(
      googleAllapotOlvas(JSON.stringify({ ...ok, state: "a b".repeat(10) })),
    ).toBeNull()
  })

  it("a registration state without the ÁSZF tick is invalid: the callback can never create an account without it", () => {
    const reg = { state: STATE, mod: "regisztracio", kozeg: "hu" } as const
    expect(googleAllapotOlvas(JSON.stringify(reg))).toBeNull()
    expect(
      googleAllapotOlvas(JSON.stringify({ ...reg, aszf: false })),
    ).toBeNull()
    expect(
      googleAllapotOlvas(JSON.stringify({ ...reg, aszf: "on" })),
    ).toBeNull()
    expect(googleAllapotOlvas(JSON.stringify({ ...reg, aszf: true }))).toEqual({
      ...reg,
      aszf: true,
    })
    // belepesnel nincs jelolonegyzet, es nem is kell
    expect(
      googleAllapotOlvas(JSON.stringify({ ...reg, mod: "belepes" })),
    ).not.toBeNull()
  })

  it("the callback needs a code and a state, an error from Google is an error", () => {
    expect(
      googleVisszahivasParams(
        new URLSearchParams(`code=c&state=${STATE}&scope=x`),
      ),
    ).toEqual({
      code: "c",
      state: STATE,
    })
    expect(
      "hiba" in googleVisszahivasParams(new URLSearchParams("code=c")),
    ).toBe(true)
    expect(
      "hiba" in
        googleVisszahivasParams(
          new URLSearchParams(`error=access_denied&state=${STATE}`),
        ),
    ).toBe(true)
  })

  it("only the three signed-in states give a sign-in; the rest never do", () => {
    for (const s of ["already", "linked", "created"])
      expect(googleKimenet(s)).toBe("ok")
    expect(googleKimenet("no_account")).toBe("nincs-fiok")
    expect(googleKimenet("confirmation_sent")).toBe("level")
    expect(googleKimenet("confirmation_unavailable")).toBe("nincs-level")
    for (const s of ["", "ok", undefined, null, "created2"])
      expect(googleKimenet(s)).toBe("hiba")
  })

  it("the address of a confirmation token is read for display only, and anything odd is none", () => {
    const tok = (obj: unknown) =>
      `${Buffer.from(JSON.stringify(obj)).toString("base64url")}.sig`
    expect(googleLinkCimzett(tok({ email: "vevo@pelda.hu" }))).toBe(
      "vevo@pelda.hu",
    )
    for (const rossz of [
      tok({ email: "nem cim" }),
      tok({ email: "<script>@x.hu" }),
      tok({ email: 5 }),
      tok({}),
      "csak-torzs",
      `${Buffer.from("nem json").toString("base64url")}.sig`,
      "a.b.c",
      "x".repeat(2001),
      undefined,
      null,
    ])
      expect(googleLinkCimzett(rossz)).toBeNull()
  })
})
