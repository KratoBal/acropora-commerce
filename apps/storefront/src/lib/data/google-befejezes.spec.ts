import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest"

const jar = vi.hoisted(() => {
  const m = new Map<string, string>()
  return {
    m,
    get: (k: string) => (m.has(k) ? { value: m.get(k)! } : undefined),
    set: vi.fn((k: string, v: string, o?: { maxAge?: number }) => {
      if (o?.maxAge !== undefined && o.maxAge < 0) m.delete(k)
      else m.set(k, v)
    }),
  }
})
vi.mock("next/headers", () => ({ cookies: async () => jar }))
const jelek = vi.hoisted(() => ({
  ervenytelenit: vi.fn(),
  kosar: { id: "cart_1" as string | null },
}))
vi.mock("next/cache", () => ({ revalidateTag: jelek.ervenytelenit }))
const beallitva = vi.hoisted(() => ({ token: vi.fn() }))
vi.mock("./cookies", () => ({
  setAuthToken: (t: string) => beallitva.token(t),
  getCacheTag: async (nev: string) => nev,
  getCartId: async () => jelek.kosar.id,
}))
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk_test",
}))

import {
  GOOGLE_ALLAPOT_SUTI,
  GOOGLE_REGISZTRACIO_SUTI,
  googleAllapotSzoveg,
  googleRegisztracioOlvas,
  googleRegisztracioSzoveg,
} from "@lib/util/google-login"

import {
  googleBefejezes,
  googleBefejezesLepessel,
  googleElotolt,
  googleMegerosites,
  googleRegisztracioBefejez,
} from "./google-befejezes"

const STATE = "s".repeat(64)
const keresek: { ut: string; method: string; auth?: string; body?: unknown }[] =
  []
let valaszok: Record<string, { status: number; body: unknown }>
// a hivas, amire a mock nem ismer valaszt: egyetlen tesztben sem mehet ki (card e494b527: a kosar-atvitel nem letezo utra ment)
let ismeretlen: string[] = []

beforeEach(() => {
  jar.m.clear()
  jar.set.mockClear()
  beallitva.token.mockReset()
  jelek.ervenytelenit.mockReset()
  jelek.kosar.id = "cart_1"
  keresek.length = 0
  valaszok = {
    "GET /auth/customer/google/callback": {
      status: 200,
      body: { token: "T1" },
    },
    "POST /store/google-login/complete": {
      status: 200,
      body: { status: "linked" },
    },
    "POST /auth/token/refresh": { status: 200, body: { token: "T2" } },
    "POST /store/customers/me/aszf-elfogadas": { status: 200, body: {} },
    "POST /store/carts/cart_1/customer": { status: 200, body: {} },
    "POST /store/google-login/confirm": {
      status: 200,
      body: { status: "linked" },
    },
  }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const ut = url.replace("https://bolt.test", "")
      const kulcs = `${init.method} ${ut.split("?")[0]}`
      keresek.push({
        ut,
        method: String(init.method),
        auth: (init.headers as Record<string, string>)?.authorization,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      })
      if (!valaszok[kulcs]) ismeretlen.push(kulcs)
      const v = valaszok[kulcs] ?? { status: 404, body: {} }
      return new Response(JSON.stringify(v.body), { status: v.status })
    }),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  const kuldott = ismeretlen
  ismeretlen = []
  expect(kuldott).toEqual([])
})

const suti = (
  mod: "belepes" | "regisztracio" = "belepes",
  kozeg: "hu" | "en-hu" = "hu",
) =>
  jar.m.set(
    GOOGLE_ALLAPOT_SUTI,
    googleAllapotSzoveg({
      state: STATE,
      mod,
      kozeg,
      ...(mod === "regisztracio" ? { aszf: true as const } : {}),
    }),
  )
const params = (over = "") =>
  new URLSearchParams(`code=C&state=${STATE}${over}`)

/**
 * A GOOGLE-BELEPES VEGE (card 28d69de0, 2. szelet). MI PIROSIT: ha a `state` nem egyezik a bongeszo sutijevel, vagy a suti hianyzik (bejelentkezes-hamisitas: egy ravett link); ha a suti nem egyszer hasznalatos; ha a
 * `create` a belepo gombbol is `true` lenne (fiokot hozna letre ASZF nelkul); ha a `confirmation_sent` / `no_account` bejelentkeztetne; ha a belepo token a vevohoz kotes (frissites) elott kerulne a sutibe; ha uj fiokra nem
 * rogzulne az ASZF; ha a hiba utan a suti mégis beallna; ha a megerosites hibaja ervenyes kimenetnek latszana.
 */
describe("googleBefejezes", () => {
  it("a linked account: the code is exchanged, completed (no create), refreshed, the customer-bound token is the cookie", async () => {
    suti("belepes")
    expect(await googleBefejezes("hu", params())).toBe("ok")
    expect(keresek.map((k) => `${k.method} ${k.ut.split("?")[0]}`)).toEqual([
      "GET /auth/customer/google/callback",
      "POST /store/google-login/complete",
      "POST /auth/token/refresh",
      "POST /store/carts/cart_1/customer",
    ])
    expect(keresek[0]!.ut).toContain("code=C")
    expect(keresek[1]!.body).toEqual({ create: false, locale: "hu" })
    expect(keresek[1]!.auth).toBe("Bearer T1")
    expect(keresek[2]!.auth).toBe("Bearer T1")
    expect(beallitva.token).toHaveBeenCalledWith("T2")
    // a vendeg-kosar a belepett vevore kerul (a vevohoz kotott tokennel), es a ket gyorsitotar-cimke azonnal lejar
    const atvitel = keresek.find(
      (k) => k.ut === "/store/carts/cart_1/customer",
    )!
    expect(atvitel.auth).toBe("Bearer T2")
    expect(jelek.ervenytelenit).toHaveBeenCalledWith("customers", { expire: 0 })
    expect(jelek.ervenytelenit).toHaveBeenCalledWith("carts", { expire: 0 })
  })

  it("the English segment asks for the mails in English (slice 3)", async () => {
    suti("belepes", "en-hu")
    expect(await googleBefejezes("en-hu", params())).toBe("ok")
    expect(keresek[1]!.body).toEqual({ create: false, locale: "en" })
  })

  it("without a cart nothing is transferred, and a failing transfer does not undo the sign-in", async () => {
    suti()
    jelek.kosar.id = null
    expect(await googleBefejezes("hu", params())).toBe("ok")
    expect(keresek.some((k) => k.ut.startsWith("/store/carts/"))).toBe(false)
    suti()
    jelek.kosar.id = "cart_1"
    valaszok["POST /store/carts/cart_1/customer"] = { status: 500, body: {} }
    const naplo = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await googleBefejezes("hu", params())).toBe("ok")
    expect(beallitva.token).toHaveBeenLastCalledWith("T2")
    // a hiba nem marad nema: a lepes neve es a bolt allapotkodja a naploban
    expect(naplo).toHaveBeenCalledWith(
      "[google-login] kosar-atvitel failed: 500",
    )
    naplo.mockRestore()
  })

  it("the registration button may create an account, and then the ÁSZF acceptance is recorded with the customer-bound token", async () => {
    suti("regisztracio")
    valaszok["POST /store/google-login/complete"] = {
      status: 200,
      body: { status: "created" },
    }
    expect(await googleBefejezes("hu", params())).toBe("ok")
    expect(keresek[1]!.body).toEqual({ create: true, locale: "hu" })
    const aszf = keresek.find(
      (k) => k.ut === "/store/customers/me/aszf-elfogadas",
    )!
    expect(aszf.auth).toBe("Bearer T2")
    expect(beallitva.token).toHaveBeenCalledWith("T2")
  })

  it("a registration state in the cookie WITHOUT the ÁSZF tick never creates an account (the callback guard, barracuda 73650)", async () => {
    jar.m.set(
      GOOGLE_ALLAPOT_SUTI,
      googleAllapotSzoveg({ state: STATE, mod: "regisztracio", kozeg: "hu" }),
    )
    expect(await googleBefejezes("hu", params())).toBe("hiba")
    expect(
      keresek.find((k) => k.ut === "/store/google-login/complete"),
    ).toBeUndefined()
    expect(beallitva.token).not.toHaveBeenCalled()
  })

  it("a failed ÁSZF record does not undo the sign-in (as on the password path)", async () => {
    suti("regisztracio")
    valaszok["POST /store/google-login/complete"] = {
      status: 200,
      body: { status: "created" },
    }
    valaszok["POST /store/customers/me/aszf-elfogadas"] = {
      status: 500,
      body: {},
    }
    expect(await googleBefejezes("hu", params())).toBe("ok")
    expect(beallitva.token).toHaveBeenCalledWith("T2")
  })

  for (const [allapot, kimenet] of [
    ["no_account", "nincs-fiok"],
    ["confirmation_sent", "level"],
    ["confirmation_unavailable", "nincs-level"],
  ] as const)
    it(`${allapot} signs nobody in (${kimenet})`, async () => {
      suti()
      valaszok["POST /store/google-login/complete"] = {
        status: 200,
        body: { status: allapot },
      }
      expect(await googleBefejezes("hu", params())).toBe(kimenet)
      expect(beallitva.token).not.toHaveBeenCalled()
      expect(keresek.some((k) => k.ut === "/auth/token/refresh")).toBe(false)
    })

  it("a state that is not the browser's, a missing cookie or another segment is refused before any call", async () => {
    suti()
    expect(
      await googleBefejezes(
        "hu",
        new URLSearchParams(`code=C&state=${"x".repeat(64)}`),
      ),
    ).toBe("hiba")
    jar.m.clear()
    expect(await googleBefejezes("hu", params())).toBe("hiba")
    suti("belepes", "hu")
    expect(await googleBefejezes("en-hu", params())).toBe("hiba")
    expect(keresek).toHaveLength(0)
    expect(beallitva.token).not.toHaveBeenCalled()
  })

  it("an error or a missing code from Google is refused", async () => {
    suti()
    expect(
      await googleBefejezes(
        "hu",
        new URLSearchParams(`error=access_denied&state=${STATE}`),
      ),
    ).toBe("hiba")
    suti()
    expect(
      await googleBefejezes("hu", new URLSearchParams(`state=${STATE}`)),
    ).toBe("hiba")
    expect(keresek).toHaveLength(0)
  })

  it("the cookie is single-use: gone after the callback, whatever the outcome", async () => {
    suti()
    await googleBefejezes("hu", params())
    expect(jar.m.has(GOOGLE_ALLAPOT_SUTI)).toBe(false)
    suti()
    await googleBefejezes("hu", new URLSearchParams("code=C&state=rossz"))
    expect(jar.m.has(GOOGLE_ALLAPOT_SUTI)).toBe(false)
  })

  it("a failing exchange, completion or refresh ends in an error and sets no cookie", async () => {
    for (const hibas of [
      "GET /auth/customer/google/callback",
      "POST /store/google-login/complete",
      "POST /auth/token/refresh",
    ]) {
      suti()
      const regi = valaszok[hibas]!
      valaszok[hibas] = { status: 401, body: {} }
      expect(await googleBefejezes("hu", params())).toBe("hiba")
      valaszok[hibas] = regi
    }
    expect(beallitva.token).not.toHaveBeenCalled()
  })
})

/*
  A HIBA LÉPÉSE A NAPLÓBAN (Balázs 2026-12-16 16:27 UTC: `?google=hiba`, és a route a lehetséges okokat egy szóba vonta össze). MI PIROSÍT: ha egy hibaág nem
  naplóz, vagy másik lépést nevez meg; ha a backend állapotkódja és hibakódja nem kerül a sorba; ha a Google kódja, az állapot (`state`) vagy egy token a naplóba kerül;
  ha az üzenetben álló e-mail-cím kiszivárog; ha a sikeres belépés is hibát naplóz.
*/
describe("googleBefejezes, the failing step is named in the log", () => {
  let naplo: MockInstance<typeof console.warn>
  beforeEach(() => {
    naplo = vi.spyOn(console, "warn").mockImplementation(() => undefined)
  })
  afterEach(() => naplo.mockRestore())
  const sorok = () => naplo.mock.calls.map((h: unknown[]) => String(h[0]))

  it("each failing branch names its own step", async () => {
    // 1. nincs süti
    expect(await googleBefejezes("hu", params())).toBe("hiba")
    // 2. más szegmens
    suti("belepes", "hu")
    await googleBefejezes("en-hu", params())
    // 3. Google hibaparaméter
    suti()
    await googleBefejezes(
      "hu",
      new URLSearchParams(`error=access_denied&state=${STATE}`),
    )
    // 4. state eltér
    suti()
    await googleBefejezes(
      "hu",
      new URLSearchParams(`code=C&state=${"x".repeat(64)}`),
    )
    // 5-7. backend lépések
    for (const hibas of [
      "GET /auth/customer/google/callback",
      "POST /store/google-login/complete",
      "POST /auth/token/refresh",
    ]) {
      suti()
      const regi = valaszok[hibas]!
      valaszok[hibas] = {
        status: 401,
        body: { message: "Could not exchange token, 400, Bad Request" },
      }
      await googleBefejezes("hu", params())
      valaszok[hibas] = regi
    }
    expect(sorok().map((s: string) => /lepes=([a-z-]+)/.exec(s)?.[1])).toEqual([
      "nincs-allapot-suti",
      "kozeg-elter",
      "google-hiba-parameter",
      "state-elter",
      "kod-csere",
      "complete",
      "token-frissites",
    ])
    expect(sorok()[2]).toContain("google=access_denied")
    expect(sorok()[4]).toContain("allapot=401")
  })

  it("the step is also RETURNED for the address (acrobot 75404): the same name as the log line, and none on success", async () => {
    suti()
    expect(await googleBefejezesLepessel("hu", params())).toEqual({
      kimenet: "ok",
    })
    jar.m.clear()
    expect(await googleBefejezesLepessel("hu", params())).toEqual({
      kimenet: "hiba",
      lepes: "nincs-allapot-suti",
    })
    suti()
    valaszok["POST /store/google-login/complete"] = { status: 500, body: {} }
    expect(await googleBefejezesLepessel("hu", params())).toEqual({
      kimenet: "hiba",
      lepes: "complete",
      allapot: 500,
    })
  })

  it("the backend's status and error code come back with the step, only in the safe shape", async () => {
    suti()
    valaszok["POST /store/google-login/complete"] = {
      status: 500,
      body: { code: "unexpected_typeerror", message: "secret anna@example.hu" },
    }
    expect(await googleBefejezesLepessel("hu", params())).toEqual({
      kimenet: "hiba",
      lepes: "complete",
      allapot: 500,
      kod: "unexpected_typeerror",
    })
    // a code with a character outside letters and underscore never travels
    suti()
    valaszok["POST /store/google-login/complete"] = {
      status: 400,
      body: { code: "x&token=1" },
    }
    expect(await googleBefejezesLepessel("hu", params())).toEqual({
      kimenet: "hiba",
      lepes: "complete",
      allapot: 400,
    })
  })

  it("a segment that differs from the cookie's is an ERROR with no call to the shop, not only a log line (barracuda 75405)", async () => {
    suti("belepes", "hu")
    keresek.length = 0
    expect(await googleBefejezesLepessel("en-hu", params())).toEqual({
      kimenet: "hiba",
      lepes: "kozeg-elter",
    })
    expect(keresek).toHaveLength(0)
    expect(beallitva.token).not.toHaveBeenCalled()
  })

  it("no code, no state, no token and no e-mail address reaches the log", async () => {
    suti()
    valaszok["POST /store/google-login/complete"] = {
      status: 500,
      body: { message: "failed for anna@example.hu with T1" },
    }
    await googleBefejezes("hu", params("&scope=x"))
    const mind = sorok().join("\n")
    expect(mind).toContain("lepes=complete")
    expect(mind).not.toContain(STATE)
    expect(mind).not.toContain("code=C")
    expect(mind).not.toContain("anna@example.hu")
    expect(mind).toContain("<e-mail>")
  })

  it("a successful sign-in logs no error", async () => {
    suti()
    expect(await googleBefejezes("hu", params())).toBe("ok")
    expect(naplo).not.toHaveBeenCalled()
  })
})

describe("googleMegerosites", () => {
  it("a valid link ties; a refused token is invalid; a missing or absurd token never calls the shop", async () => {
    expect(await googleMegerosites("TOK", "hu")).toBe("osszekotve")
    expect(keresek[0]!.body).toEqual({ token: "TOK", locale: "hu" })
    // the English page's tie is told in English (slice 3)
    expect(await googleMegerosites("TOK", "en-hu")).toBe("osszekotve")
    expect(keresek[1]!.body).toEqual({ token: "TOK", locale: "en" })
    valaszok["POST /store/google-login/confirm"] = { status: 400, body: {} }
    expect(await googleMegerosites("TOK", "hu")).toBe("ervenytelen")
    valaszok["POST /store/google-login/confirm"] = { status: 503, body: {} }
    expect(await googleMegerosites("TOK", "hu")).toBe("hiba")
    keresek.length = 0
    expect(await googleMegerosites(null, "hu")).toBe("ervenytelen")
    expect(await googleMegerosites("x".repeat(2001), "hu")).toBe("ervenytelen")
    expect(keresek).toHaveLength(0)
  })
})

/**
 * AZ ELOTOLTOTT GOOGLE-REGISZTRACIO (Balazs 2026-12-16 17:42, acrobot 75498). MI PIROSIT: ha a `no_account` nem tartja meg a tokent a rovid eletu sutiben (a vevo ujra a Google-hoz kenyszerulne); ha a
 * suti a tokent az OLDALNAK is atadja (`googleElotolt` csak a nevet es a cimet adhatja); ha az ASZF nelkuli vagy nev nelkuli kuldes hivja a backendet, vagy eldobja a tokent (a vevo nem javithat);
 * ha a backend `create: true` hivasa nem viszi a beirt nevet; ha a CIM az urlapbol is jonne; ha a lezaras (kosar, ASZF-rogzites) elter a visszahivasetol; ha a suti elfogadott kuldes utan megmarad.
 */
describe("az elotoltott Google-regisztracio", () => {
  const TOKEN =
    "eyJhbGciOiJIUzI1NiJ9.eyJhdXRoX2lkZW50aXR5X2lkIjoiYSJ9.sig-abcdefghij"
  const PROFIL = {
    email: "vevo@gmail.com",
    first_name: "Géza",
    last_name: "Kovács",
  }
  const elotoltSuti = (kozeg: "hu" | "en-hu" = "hu") =>
    jar.m.set(
      GOOGLE_REGISZTRACIO_SUTI,
      googleRegisztracioSzoveg({ token: TOKEN, kozeg, ...PROFIL }),
    )
  const hivasok = () => keresek.map((k) => `${k.method} ${k.ut.split("?")[0]}`)

  beforeEach(() => {
    valaszok["GET /auth/customer/google/callback"] = {
      status: 200,
      body: { token: TOKEN },
    }
  })

  it("no_account keeps the token and Google's name and address in the short-lived httpOnly cookie, and signs nobody in", async () => {
    suti()
    valaszok["POST /store/google-login/complete"] = {
      status: 200,
      body: { status: "no_account", profile: PROFIL },
    }
    expect(await googleBefejezes("hu", params())).toBe("nincs-fiok")
    expect(
      googleRegisztracioOlvas(jar.m.get(GOOGLE_REGISZTRACIO_SUTI)),
    ).toEqual({ token: TOKEN, kozeg: "hu", ...PROFIL })
    const beallitas = jar.set.mock.calls.find(
      (c) => c[0] === GOOGLE_REGISZTRACIO_SUTI,
    )![2] as Record<string, unknown>
    expect(beallitas).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      maxAge: 600,
      path: "/",
    })
    expect(beallitva.token).not.toHaveBeenCalled()
    expect(hivasok()).not.toContain("POST /auth/token/refresh")
  })

  it("a no_account without a usable profile leaves no cookie: the old way (Google button) stands", async () => {
    for (const profile of [undefined, { email: "nem-cim" }, "x"]) {
      jar.m.clear()
      suti()
      valaszok["POST /store/google-login/complete"] = {
        status: 200,
        body: { status: "no_account", profile },
      }
      expect(await googleBefejezes("hu", params())).toBe("nincs-fiok")
      expect(jar.m.has(GOOGLE_REGISZTRACIO_SUTI)).toBe(false)
    }
  })

  it("the page gets the name and the address, never the token; another segment or no cookie gets nothing", async () => {
    elotoltSuti()
    const r = await googleElotolt("hu")
    expect(r).toEqual(PROFIL)
    expect(JSON.stringify(r)).not.toContain(TOKEN)
    expect(await googleElotolt("en-hu")).toBeNull()
    jar.m.clear()
    expect(await googleElotolt("hu")).toBeNull()
  })

  it("the sign-up finishes on the EXISTING Google identity: the typed names, create true, the same closing as the callback, the cookie gone", async () => {
    elotoltSuti()
    valaszok["POST /store/google-login/complete"] = {
      status: 200,
      body: { status: "created" },
    }
    const r = await googleRegisztracioBefejez("hu", {
      aszf: true,
      first_name: "Béla",
      last_name: "Kovács",
    })
    expect(r).toEqual({ ok: true })
    expect(hivasok()).toEqual([
      "POST /store/google-login/complete",
      "POST /auth/token/refresh",
      "POST /store/customers/me/aszf-elfogadas",
      "POST /store/carts/cart_1/customer",
    ])
    expect(keresek[0]!.auth).toBe(`Bearer ${TOKEN}`)
    // the address is NOT in the request: it comes from the Google identity on the backend
    expect(keresek[0]!.body).toEqual({
      create: true,
      locale: "hu",
      first_name: "Béla",
      last_name: "Kovács",
    })
    expect(beallitva.token).toHaveBeenCalledWith("T2")
    expect(jar.m.has(GOOGLE_REGISZTRACIO_SUTI)).toBe(false)
  })

  it("no ASZF tick or a blank name is refused BEFORE any call, and the cookie stays so the visitor can fix it", async () => {
    elotoltSuti()
    expect(
      await googleRegisztracioBefejez("hu", {
        aszf: false,
        first_name: "Béla",
        last_name: "Kovács",
      }),
    ).toEqual({ ok: false, hiba: "aszf" })
    expect(
      await googleRegisztracioBefejez("hu", {
        aszf: true,
        first_name: "",
        last_name: "Kovács",
      }),
    ).toEqual({ ok: false, hiba: "nev" })
    expect(keresek).toHaveLength(0)
    expect(jar.m.has(GOOGLE_REGISZTRACIO_SUTI)).toBe(true)
    expect(beallitva.token).not.toHaveBeenCalled()
  })

  it("an expired or another-segment cookie is `lejart` with no call", async () => {
    expect(
      await googleRegisztracioBefejez("hu", {
        aszf: true,
        first_name: "Béla",
        last_name: "Kovács",
      }),
    ).toEqual({ ok: false, hiba: "lejart" })
    elotoltSuti("en-hu")
    expect(
      await googleRegisztracioBefejez("hu", {
        aszf: true,
        first_name: "Béla",
        last_name: "Kovács",
      }),
    ).toEqual({ ok: false, hiba: "lejart" })
    expect(keresek).toHaveLength(0)
  })

  it("a backend failure or a state that is not `created` signs nobody in, and the token is dropped (it is one-time)", async () => {
    for (const valasz of [
      { status: 500, body: {} },
      { status: 200, body: { status: "no_account" } },
      { status: 200, body: { status: "confirmation_sent" } },
    ]) {
      jar.m.clear()
      keresek.length = 0
      elotoltSuti()
      valaszok["POST /store/google-login/complete"] = valasz
      expect(
        await googleRegisztracioBefejez("hu", {
          aszf: true,
          first_name: "Béla",
          last_name: "Kovács",
        }),
      ).toEqual({ ok: false, hiba: "hiba" })
      expect(jar.m.has(GOOGLE_REGISZTRACIO_SUTI)).toBe(false)
      expect(beallitva.token).not.toHaveBeenCalled()
      expect(hivasok()).toEqual(["POST /store/google-login/complete"])
    }
  })
})
