import { beforeEach, describe, expect, it, vi } from "vitest"

const mock = vi.hoisted(() => ({ fetch: vi.fn(), headers: vi.fn() }))
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: mock.fetch } } }))
vi.mock("./cookies", () => ({ getAuthHeaders: mock.headers }))

import { retrieveTorzskartya } from "./torzskartya"

const APPLE = "https://os.example/api/public/loyalty-wallet/apple/t1"

beforeEach(() => {
  mock.fetch.mockReset()
  mock.headers.mockReset().mockResolvedValue({ authorization: "Bearer jwt" })
})

/**
 * A BEJELENTKEZETT VEVO KARTYAJA (card cbbf69e9; barracuda 73905). MI PIROSIT: ha a hivas gyorsitotarba menne (a link 180 napig a vevo nevehez ad hozzaferest); ha bejelentkezes nelkul is kerne a backendtol; ha egy backend-hiba "nincs kartya"
 * (a vevo azt hinne, nincs); ha a nem https link elerne a bongeszot.
 */
describe("retrieveTorzskartya", () => {
  it("asks with the session's token and NO cache; gives the card", async () => {
    mock.fetch.mockResolvedValue({ status: "card", apple: APPLE, google: null })
    expect(await retrieveTorzskartya()).toEqual({
      status: "card",
      apple: APPLE,
      google: null,
    })
    const [ut, init] = mock.fetch.mock.calls[0]!
    expect(ut).toBe("/store/customers/me/loyalty-wallet")
    expect(init.cache).toBe("no-store")
    expect(init.next).toBeUndefined()
    expect(init.headers.authorization).toBe("Bearer jwt")
  })

  it("signed out asks nothing", async () => {
    mock.headers.mockResolvedValue({})
    expect(await retrieveTorzskartya()).toEqual({ status: "none" })
    expect(mock.fetch).not.toHaveBeenCalled()
  })

  it("none is none; a backend failure is unavailable, never none", async () => {
    mock.fetch.mockResolvedValue({ status: "none" })
    expect(await retrieveTorzskartya()).toEqual({ status: "none" })
    mock.fetch.mockRejectedValue(new Error("500"))
    expect(await retrieveTorzskartya()).toEqual({ status: "unavailable" })
    for (const ertek of [{ status: "unavailable" }, {}, { status: "x" }, null])
      mock.fetch.mockResolvedValueOnce(ertek)
    for (let i = 0; i < 4; i++)
      expect(await retrieveTorzskartya().catch(() => "hiba")).toEqual({
        status: "unavailable",
      })
  })

  it("a link that is not a full https address is dropped; a card with none left is unavailable, never none", async () => {
    mock.fetch.mockResolvedValue({
      status: "card",
      apple: "http://x.y/z",
      google: "javascript:alert(1)",
    })
    expect(await retrieveTorzskartya()).toEqual({ status: "unavailable" })
    mock.fetch.mockResolvedValue({ status: "card", apple: null, google: null })
    expect(await retrieveTorzskartya()).toEqual({ status: "unavailable" })
    mock.fetch.mockResolvedValue({
      status: "card",
      apple: "http://x.y/z",
      google: APPLE,
    })
    expect(await retrieveTorzskartya()).toEqual({
      status: "card",
      apple: null,
      google: APPLE,
    })
  })
})
