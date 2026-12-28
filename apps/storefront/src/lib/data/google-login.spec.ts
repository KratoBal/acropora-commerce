import { beforeEach, describe, expect, it, vi } from "vitest"

const mock = vi.hoisted(() => ({
  megerosites: vi.fn(),
  navigalas: vi.fn(),
  suti: vi.fn(),
}))
vi.mock("./google-befejezes", () => ({ googleMegerosites: mock.megerosites }))
vi.mock("next/headers", () => ({ cookies: async () => ({ set: mock.suti }) }))
vi.mock("next/navigation", () => ({
  redirect: (cim: string) => {
    mock.navigalas(cim)
    throw new Error("NEXT_REDIRECT")
  },
}))
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk",
}))

import { googleKezdes, googleMegerosit } from "./google-login"

const urlap = (kozeg: string | null, token: string | null) => {
  const f = new FormData()
  if (kozeg !== null) f.set("kozeg", kozeg)
  if (token !== null) f.set("token", token)
  return f
}

beforeEach(() => {
  mock.megerosites.mockReset().mockResolvedValue("osszekotve")
  mock.navigalas.mockReset()
})

/**
 * A MEGEROSITES GOMBJA, A SZERVER-MUVELET (barracuda 73561): ez az EGYETLEN hely, ami a tokennel megerosit. MI PIROSIT: ha a muvelet nem hivja a megerositest a tokennel; ha idegen szegmensen is dolgozna; ha a kimenet nem a belepo oldalra
 * megy; ha token nelkul a backendet hivna.
 */
describe("googleMegerosit", () => {
  it("confirms with the token, once, and sends the outcome to the account page", async () => {
    await expect(googleMegerosit(urlap("hu", "TOK"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.megerosites).toHaveBeenCalledTimes(1)
    expect(mock.megerosites).toHaveBeenCalledWith("TOK", "hu")
    expect(mock.navigalas).toHaveBeenCalledWith("/hu/account?google=osszekotve")
  })

  it("the outcome of a refused token is told as is", async () => {
    mock.megerosites.mockResolvedValue("ervenytelen")
    await expect(googleMegerosit(urlap("en-hu", "TOK"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.navigalas).toHaveBeenCalledWith(
      "/en-hu/account?google=ervenytelen",
    )
  })

  it("another segment confirms nothing", async () => {
    await expect(googleMegerosit(urlap("de-hu", "TOK"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.megerosites).not.toHaveBeenCalled()
    expect(mock.navigalas).toHaveBeenCalledWith("/")
  })

  it("a missing token reaches the confirmation as null (it answers invalid), never as a made-up value", async () => {
    mock.megerosites.mockResolvedValue("ervenytelen")
    await expect(googleMegerosit(urlap("hu", null))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.megerosites).toHaveBeenCalledWith(null, "hu")
  })
})

describe("googleKezdes: the registration button needs the ÁSZF checkbox on the server too", () => {
  const kezd = (mod: string, aszf: string | null) => {
    const f = new FormData()
    f.set("kozeg", "hu")
    f.set("mod", mod)
    if (aszf !== null) f.set("aszf", aszf)
    return f
  }

  it("registration without the tick goes back with 'aszf', and nothing is asked of the shop", async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    await expect(googleKezdes(kezd("regisztracio", null))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.navigalas).toHaveBeenCalledWith("/hu/account?google=aszf")
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it("the state cookie of a registration carries the tick, the one of a sign-in does not", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              location: "https://accounts.google.com/o?state=" + "s".repeat(40),
            }),
            { status: 200 },
          ),
      ),
    )
    mock.suti.mockClear()
    await expect(googleKezdes(kezd("regisztracio", "on"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(JSON.parse(mock.suti.mock.calls[0]![1]).aszf).toBe(true)
    mock.suti.mockClear()
    await expect(googleKezdes(kezd("belepes", null))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(JSON.parse(mock.suti.mock.calls[0]![1]).aszf).toBeUndefined()
    vi.unstubAllGlobals()
  })

  it("registration with the tick starts; sign-in needs no tick", async () => {
    const fetchSpy = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            location: "https://accounts.google.com/o?state=" + "s".repeat(40),
          }),
          { status: 200 },
        ),
    )
    vi.stubGlobal("fetch", fetchSpy)
    await expect(googleKezdes(kezd("regisztracio", "on"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.navigalas).toHaveBeenLastCalledWith(
      expect.stringContaining("accounts.google.com"),
    )
    await expect(googleKezdes(kezd("belepes", null))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.navigalas).toHaveBeenLastCalledWith(
      expect.stringContaining("accounts.google.com"),
    )
    vi.unstubAllGlobals()
  })
})

// a kosárból indult Google-belépés a zárt lista kulcsát sütiben viszi magával (kártya 125456f5)
describe("googleKezdes: the way back after Google", () => {
  const kezd = async (vissza: string | null) => {
    mock.suti.mockClear()
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          location:
            "https://accounts.google.com/o/oauth2/v2/auth?state=abc123def456ghi789",
        }),
      ),
    )
    const f = new FormData()
    f.set("kozeg", "hu")
    f.set("mod", "belepes")
    if (vissza !== null) f.set("vissza", vissza)
    await expect(googleKezdes(f)).rejects.toThrow("NEXT_REDIRECT")
    vi.unstubAllGlobals()
    return mock.suti.mock.calls.find(([nev]) => nev === "_belepes_vissza")!
  }

  it("keeps a listed key for the callback", async () => {
    const [, ertek, beallitas] = await kezd("kosar")
    expect(ertek).toBe("kosar")
    expect(beallitas).toMatchObject({ httpOnly: true, path: "/" })
    expect(beallitas.maxAge).toBeGreaterThan(0)
  })

  it("drops anything else, and an earlier attempt's key with it", async () => {
    for (const vissza of [null, "https://example.com", "/cart"]) {
      const [, ertek, beallitas] = await kezd(vissza)
      expect(ertek).toBe("")
      expect(beallitas.maxAge).toBe(-1)
    }
  })
})
