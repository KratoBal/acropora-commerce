import { beforeEach, describe, expect, it, vi } from "vitest"

const sdkMock = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock("@lib/config", () => ({ sdk: { client: sdkMock } }))

import { productShipping } from "./product-shipping"

beforeEach(() => {
  sdkMock.fetch.mockReset()
})

/**
 * A TERMEK SZALLITASI SORAI A KIRAKATBAN (eedb3e4e). MI PIROSIT: ha a kerdes nem a termek azonositojaval, kodolva menne; ha egy hibas alaku sor
 * (ismeretlen szerep, tort vagy negativ osszeg, szoveg) a lapra jutna; ha a hiba kivetel lenne (a lapon hianyzo mondat, nem hiba); ha a valasz
 * nem tomb lenne es megis lista jonne; ha az ingyenes hatar nelkuli (null) sor elveszne.
 */
describe("productShipping", () => {
  it("asks for the product by its encoded id, with a five-minute cache", async () => {
    sdkMock.fetch.mockResolvedValue({ lines: [] })
    await productShipping("prod a/b")
    expect(sdkMock.fetch).toHaveBeenCalledWith(
      "/store/product-shipping?product_id=prod%20a%2Fb",
      { method: "GET", next: { revalidate: 300 } },
    )
  })

  it("keeps well-formed lines, including the one that is never free", async () => {
    sdkMock.fetch.mockResolvedValue({
      lines: [
        { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
        { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
      ],
    })
    expect(await productShipping("p")).toEqual([
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
      { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
    ])
  })

  it("drops malformed lines and invents nothing", async () => {
    sdkMock.fetch.mockResolvedValue({
      lines: [
        { role: "PICKUP", amount_huf: 0, free_from_huf: null },
        { role: "FOXPOST", amount_huf: 11.5, free_from_huf: null },
        { role: "FOXPOST", amount_huf: -1, free_from_huf: null },
        { role: "FOXPOST", amount_huf: "1150", free_from_huf: null },
        { role: "GLS_NORMAL", amount_huf: 3500 },
        null,
        "x",
        { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
      ],
    })
    expect(await productShipping("p")).toEqual([
      { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
    ])
  })

  it("a failure, an empty id or a non-list answer is null, never an exception", async () => {
    sdkMock.fetch.mockRejectedValue(new Error("503"))
    expect(await productShipping("p")).toBeNull()
    sdkMock.fetch.mockResolvedValue({ lines: "nem tomb" })
    expect(await productShipping("p")).toBeNull()
    sdkMock.fetch.mockResolvedValue(null)
    expect(await productShipping("p")).toBeNull()
    sdkMock.fetch.mockClear()
    expect(await productShipping("")).toBeNull()
    expect(sdkMock.fetch).not.toHaveBeenCalled()
  })
})
