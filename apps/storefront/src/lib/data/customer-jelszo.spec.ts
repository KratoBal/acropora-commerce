import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("./cookies", () => ({
  getAuthHeaders: vi.fn(async () => ({ authorization: "Bearer x" })),
  getCacheTag: vi.fn(async () => "customers"),
  getCacheOptions: vi.fn(async () => ({})),
  setAuthToken: vi.fn(async () => {}),
}))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))

import { setAuthToken } from "./cookies"
import { changePassword } from "./customer"

const urlap = (mezok: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(mezok)) fd.set(k, v)
  return fd
}
const JO = {
  current_password: "regi-jelszo",
  new_password: "uj-jelszo-12",
  new_password_again: "uj-jelszo-12",
}

beforeEach(() => {
  sdk.client.fetch.mockResolvedValue({ success: true })
})
afterEach(() => vi.clearAllMocks())

/**
 * A JELSZOCSERE (257:191). MI PIROSIT: ha ures mezovel vagy eltero uj
 * jelszavakkal a szerverhez fordul; ha nem a sajat vegpontunkat hivja, vagy a
 * munkamenet nelkul; ha a rossz jelenlegi jelszo nyers angol szovegkent jon
 * vissza (a valasz KOD, a komponens fordit); ha barmelyik jelszo visszakerul a valaszba.
 */
describe("a jelszó módosítása", () => {
  it("a jelenlegi és az új jelszót küldi a saját végpontra, a munkamenettel", async () => {
    const valasz = await changePassword(null, urlap(JO))
    expect(valasz).toEqual({ state: "success" })
    const [ut, opciok] = sdk.client.fetch.mock.calls[0]
    expect(ut).toBe("/store/customers/me/password")
    expect(opciok).toMatchObject({
      method: "POST",
      headers: { authorization: "Bearer x" },
      body: { current_password: "regi-jelszo", new_password: "uj-jelszo-12" },
    })
  })

  it("a lap nyelvét is küldi; ismeretlen nyelvet nem", async () => {
    for (const locale of ["en", "de"])
      await changePassword(null, urlap({ ...JO, locale }))
    expect(
      sdk.client.fetch.mock.calls.map(([, opciok]) => opciok.body.locale),
    ).toEqual(["en", undefined])
  })

  it("a csere után az új tokennel marad bent; hibánál a régi marad", async () => {
    sdk.client.fetch.mockResolvedValueOnce({ success: true, token: "uj-token" })
    await changePassword(null, urlap(JO))
    expect(setAuthToken).toHaveBeenCalledExactlyOnceWith("uj-token")
    vi.mocked(setAuthToken).mockClear()
    sdk.client.fetch.mockRejectedValueOnce(new Error("x"))
    await changePassword(null, urlap(JO))
    expect(setAuthToken).not.toHaveBeenCalled()
  })

  it("üres mezővel nem fordul a szerverhez", async () => {
    const valasz = await changePassword(
      null,
      urlap({ ...JO, current_password: "" }),
    )
    expect(valasz).toEqual({
      state: "error",
      error: "all_fields_required",
    })
    expect(sdk.client.fetch).not.toHaveBeenCalled()
  })

  it("eltérő új jelszavakkal nem fordul a szerverhez", async () => {
    const valasz = await changePassword(
      null,
      urlap({ ...JO, new_password_again: "masik" }),
    )
    expect(valasz).toEqual({
      state: "error",
      error: "new_passwords_differ",
    })
    expect(sdk.client.fetch).not.toHaveBeenCalled()
  })

  it("a rossz jelenlegi jelszó kódként jön vissza, jelszó nélkül", async () => {
    sdk.client.fetch.mockRejectedValue(
      new Error("Current password is incorrect"),
    )
    const valasz = await changePassword(null, urlap(JO))
    expect(valasz).toEqual({
      state: "error",
      error: "current_password_wrong",
    })
    expect(JSON.stringify(valasz)).not.toContain("regi-jelszo")
    expect(JSON.stringify(valasz)).not.toContain("uj-jelszo-12")
  })

  it("más szerverhiba az általános mondatot kapja, nem a nyers szöveget", async () => {
    sdk.client.fetch.mockRejectedValue(
      new Error("Password could not be changed"),
    )
    const valasz = await changePassword(null, urlap(JO))
    expect(valasz?.state).toBe("error")
    expect(JSON.stringify(valasz)).not.toContain("could not")
    expect(valasz).toEqual({ state: "error", error: "generic" })
  })
})
