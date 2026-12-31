import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  store: { customer: { retrieve: vi.fn(), create: vi.fn() } },
  client: { fetch: vi.fn() },
}))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("./cookies", () => ({
  setPendingCustomer: vi.fn(),
  getPendingCustomer: vi.fn(async () => null),
  removePendingCustomer: vi.fn(),
  setAuthToken: vi.fn(),
  getCacheTag: vi.fn(async () => "x"),
  getCartId: vi.fn(async () => null),
}))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
let cim: string | null = null
vi.mock("next/headers", () => ({
  headers: async () => new Headers(cim ? { "x-real-ip": cim } : {}),
}))

import { VEVOI_AJTO_FEJLEC } from "@lib/util/vevoi-ajto-fejlec"
import { BELEPESI_KORLAT } from "./belepesi-korlat"
import { login, signup } from "./customer"
import { jelszoVisszaallitasAkcio } from "./jelszo-visszaallitas"
import { identitasLetrehoz, jelszoBelepes } from "./vevoi-ajto"

/*
  WHAT TURNS THIS RED: one visitor trying past the allowance, on one address or on many, as a sign-in or as a sign-up; the refused try still
  reaching the shop; another visitor refused for it; a sign-in that succeeded, or a shop that did not answer, counted as a wrong one; visitors
  whose address says nothing counted together; a call to the three doors without the signature, or with another value than the backend takes.
*/
const BELEPES = "/auth/customer/emailpass"
const HIBAS = Object.assign(new Error("Invalid email or password"), {
  status: 401,
})
/** A bolt: `jo` a helyes jelszo, minden mas 401; a regisztracio foglalt cimet mond a `foglalt` cimekre. */
const bolt = async (ut: string, keres: { body: Record<string, string> }) => {
  if (ut === `${BELEPES}/register`) {
    if (keres.body.email!.startsWith("foglalt"))
      throw Object.assign(new Error("Identity with email already exists"), {
        status: 401,
        statusText: "Unauthorized",
      })
    return { token: "reg" }
  }
  if (ut === BELEPES) {
    if (keres.body.password !== "jo-jelszo-123") throw HIBAS
    return { token: "be" }
  }
  return {}
}
const urlap = (mezok: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(mezok)) fd.set(k, v)
  return fd
}
const be = (email: string, password = "rossz-jelszo-1") =>
  login(null, urlap({ email, password }))
const reg = (email: string, password = "rossz-jelszo-1") =>
  signup(null, urlap({ email, password, password_again: password, aszf: "on" }))
const hibaja = (v: Awaited<ReturnType<typeof login>>) =>
  v?.state === "error" ? v.error : v?.state

let most = 1_766_000_000_000
beforeEach(() => {
  most += 48 * 3_600_000
  vi.spyOn(Date, "now").mockImplementation(() => most)
  vi.stubEnv("STOREFRONT_REVALIDATE_SECRET", "t".repeat(32))
  vi.stubEnv("REDIS_URL", "")
  sdk.client.fetch.mockImplementation(bolt as never)
  sdk.store.customer.retrieve.mockResolvedValue({ customer: { id: "c" } })
  cim = "198.51.100.1"
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  sdk.client.fetch.mockReset()
})

describe("a látogató kerete", () => {
  it("a számok", () => {
    const perc = 60_000
    expect(BELEPESI_KORLAT).toEqual({
      belepesRovid: { max: 20, ablakMs: 10 * perc },
      belepesNap: { max: 100, ablakMs: 1440 * perc },
      regisztracioRovid: { max: 10, ablakMs: 10 * perc },
      regisztracioNap: { max: 50, ablakMs: 1440 * perc },
      jelszokeres: { max: 20, ablakMs: 10 * perc },
      jelszokeresNap: { max: 100, ablakMs: 1440 * perc },
    })
  })

  it("húsz sikertelen belépés után a 21. nem jut el a boltig, más-más címmel sem; egy másik látogató belép", async () => {
    for (let i = 0; i < 20; i++)
      expect(hibaja(await be(`v${i}@example.hu`))).toBe("invalid_credentials")
    sdk.client.fetch.mockClear()
    expect(await be("v20@example.hu", "jo-jelszo-123")).toEqual({
      state: "error",
      error: "sign_in_limit",
      ertekek: { email: "v20@example.hu" },
    })
    expect(sdk.client.fetch).not.toHaveBeenCalled()
    cim = "198.51.100.2"
    expect(hibaja(await be("v21@example.hu", "jo-jelszo-123"))).toBe("success")
    cim = "198.51.100.1"
    most += 10 * 60_000
    expect(hibaja(await be("v22@example.hu"))).toBe("invalid_credentials")
  })

  it("a két űrlap közös kerete", async () => {
    for (let i = 0; i < 10; i++) {
      expect(hibaja(await reg(`foglalt${i}@example.hu`))).toBe(
        "invalid_credentials",
      )
      expect(hibaja(await be(`v${i}@example.hu`))).toBe("invalid_credentials")
    }
    sdk.client.fetch.mockClear()
    expect(hibaja(await be("v@example.hu"))).toBe("sign_in_limit")
    expect(hibaja(await reg("foglalt@example.hu"))).toBe("sign_in_limit")
    expect(sdk.client.fetch).not.toHaveBeenCalled()
  })

  it("a regisztrációnak saját kerete is van, a sikeres is számít; az elutasított nem fogyaszt a belépésből", async () => {
    for (let i = 0; i < 10; i++)
      expect(hibaja(await reg(`uj${i}@example.hu`, "jo-jelszo-123"))).toBe(
        "success",
      )
    for (let i = 0; i < 30; i++)
      expect(hibaja(await reg("uj@example.hu", "jo-jelszo-123"))).toBe(
        "sign_in_limit",
      )
    expect(hibaja(await be("v@example.hu"))).toBe("invalid_credentials")
  })

  it("a bolt által visszautasított regisztráció a belépésből nem fogyaszt, a saját keretéből igen", async () => {
    sdk.client.fetch.mockRejectedValue(
      Object.assign(new Error("Password too short"), { status: 400 }),
    )
    for (let i = 0; i < BELEPESI_KORLAT.regisztracioRovid.max; i++)
      expect(hibaja(await reg(`uj${i}@example.hu`))).not.toBe("sign_in_limit")
    expect(hibaja(await reg("meg@example.hu"))).toBe("sign_in_limit")
    sdk.client.fetch.mockImplementation(bolt as never)
    for (let i = 0; i < BELEPESI_KORLAT.belepesRovid.max; i++)
      expect(hibaja(await be(`regi${i}@example.hu`))).not.toBe("sign_in_limit")
    expect(hibaja(await be("regi@example.hu"))).toBe("sign_in_limit")
  })

  it.each([
    ["hiányzik", null],
    ["privát", "172.18.0.1"],
  ])(
    "ha a látogató címe %s, nem számol, és tíz percenként egy hibasor szól róla, cím nélkül",
    async (_nev, ertek) => {
      const hibak = vi.spyOn(console, "error").mockImplementation(() => {})
      cim = ertek
      for (let i = 0; i < 25; i++)
        expect(hibaja(await be(`a${i}@example.hu`))).not.toBe("sign_in_limit")
      expect(hibak.mock.calls).toEqual([
        [expect.stringContaining("nem szamolhato")],
      ])
      expect(String(hibak.mock.calls[0])).not.toMatch(/172|@/)
      most += 10 * 60_000
      await be("b@example.hu")
      expect(hibak).toHaveBeenCalledTimes(2)
    },
  )

  it("a sikeres belépés nem fogyaszt, és az sem, ha a bolt nem felelt", async () => {
    for (let i = 0; i < 30; i++)
      expect(hibaja(await be("v@example.hu", "jo-jelszo-123"))).toBe("success")
    for (const hiba of [
      new Error("fetch failed"),
      Object.assign(new Error("Bad Gateway"), { status: 502 }),
    ]) {
      sdk.client.fetch.mockRejectedValue(hiba)
      for (let i = 0; i < 25; i++)
        expect(hibaja(await be("v@example.hu"))).toBe("generic")
    }
    sdk.client.fetch.mockImplementation(bolt as never)
    for (let i = 0; i < 20; i++) await be("v@example.hu")
    expect(hibaja(await be("v@example.hu"))).toBe("sign_in_limit")
  })

  it("a napi keret a lassan haladót is megállítja", async () => {
    for (let i = 0; i < 100; i++) {
      most += 11 * 60_000
      expect(hibaja(await be(`v${i}@example.hu`))).toBe("invalid_credentials")
    }
    most += 11 * 60_000
    expect(hibaja(await be("v@example.hu"))).toBe("sign_in_limit")
  })

  it.each([null, "172.18.0.1"])("%s címmel nem számol", async (c) => {
    cim = c
    for (let i = 0; i < 25; i++)
      expect(hibaja(await be("v@example.hu"))).toBe("invalid_credentials")
  })

  it("a bolt címenkénti korlátja ugyanazt a mondatot kapja", async () => {
    sdk.client.fetch.mockRejectedValue(
      Object.assign(new Error("Too many attempts, try again"), { status: 429 }),
    )
    expect(hibaja(await be("v@example.hu"))).toBe("sign_in_limit")
  })

  it("az „Elfelejtett jelszó” kérése a kizárt látogatónak is megy, a saját kerete után nem", async () => {
    for (let i = 0; i < 21; i++) await be(`v${i}@example.hu`)
    const kerj = () =>
      jelszoVisszaallitasAkcio(null, urlap({ email: "v@example.hu" }))
    for (let i = 0; i < 20; i++)
      expect(await kerj()).toEqual({ state: "success" })
    expect(await kerj()).toMatchObject({ error: "too_many_attempts" })
    // naponta szazat, lassan haladva is
    for (let i = 20; i < 100; i++) {
      most += 11 * 60_000
      expect(await kerj()).toEqual({ state: "success" })
    }
    most += 11 * 60_000
    expect(await kerj()).toMatchObject({ error: "too_many_attempts" })
  })
})

describe("az aláírás", () => {
  // the backend's `direct-caller-limits.unit.spec.ts` holds the same value
  const ALAIRAS =
    "1766000000.abf567b2d3b5459b3aa47ae5ec462290a58d43d4996b68e3c5d05686a540252f"

  it("mind a három ajtón ott van, és a regisztráció utáni második belépésen is", async () => {
    vi.mocked(Date.now).mockReturnValue(1_766_000_000_999)
    cim = "198.51.100.50"
    sdk.store.customer.retrieve.mockRejectedValue(new Error("nincs"))
    await reg("uj@example.hu", "jo-jelszo-123")
    await jelszoVisszaallitasAkcio(null, urlap({ email: "v@example.hu" }))
    const ajtok = sdk.client.fetch.mock.calls.filter(([ut]) =>
      String(ut).startsWith("/auth/"),
    )
    expect(ajtok.map(([ut]) => ut)).toEqual([
      `${BELEPES}/register`,
      BELEPES,
      BELEPES,
      `${BELEPES}/reset-password`,
    ])
    for (const [, keres] of ajtok)
      expect(keres.headers[VEVOI_AJTO_FEJLEC]).toBe(ALAIRAS)
  })

  it("titok nélkül a hívás fejléc nélkül megy, és egy hibasor szól róla", async () => {
    vi.stubEnv("STOREFRONT_REVALIDATE_SECRET", "")
    const sor = vi.spyOn(console, "error").mockImplementation(() => {})
    await be("v@example.hu")
    await be("v@example.hu")
    expect(sdk.client.fetch.mock.calls[0]![1].headers).toEqual({})
    expect(sor).toHaveBeenCalledTimes(1)
    expect(sor.mock.calls[0]![0]).toContain("STOREFRONT_REVALIDATE_SECRET")
  })
})

describe("a bolt válasza", () => {
  it.each([
    ["token", { token: "t" }, "t"],
    ["átirányítás", { location: "https://x" }, { location: "https://x" }],
    [
      "további lépés",
      { token: "t", verification_required: true },
      { tovabbi_lepes: true },
    ],
    [
      "második tényező",
      { token: "t", mfa_challenge: {} },
      { tovabbi_lepes: true },
    ],
  ])("%s", async (_nev, valasz, kapott) => {
    sdk.client.fetch.mockResolvedValue(valasz)
    expect(await jelszoBelepes("v@example.hu", "x")).toEqual(kapott)
  })
  it("token nélkül hiba, belépésnél és regisztrációnál", async () => {
    sdk.client.fetch.mockResolvedValue({})
    await expect(jelszoBelepes("v@example.hu", "x")).rejects.toThrow()
    await expect(identitasLetrehoz("v@example.hu", "x")).rejects.toThrow()
  })
})
