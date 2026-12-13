import { beforeEach, describe, expect, it, vi } from "vitest"

const sdkMock = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock("@lib/config", () => ({ sdk: { client: sdkMock } }))

import { productShipping, shippingLinesOfClass } from "./product-shipping"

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

/**
 * A KOSAR OSZTALYANAK SORAI (`/store/shipping-lines`): ugyanaz az alak-ellenorzes, mint a termekoldale. MI PIROSIT: ha a kerdes nem az osztaly kodolt nevevel menne; ha egy hibas sor a savba jutna; ha a hiba kivetel lenne;
 * ha ures osztalynevre hivas menne ki.
 */
describe("shippingLinesOfClass", () => {
  it("asks by the encoded class name, with a five-minute cache, and keeps well-formed lines only", async () => {
    sdkMock.fetch.mockResolvedValue({
      lines: [
        { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
        { role: "NOPE", amount_huf: 1, free_from_huf: null },
        { role: "GLS_NORMAL", amount_huf: -5, free_from_huf: null },
      ],
    })
    expect(await shippingLinesOfClass("NORMAL")).toEqual([
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
    ])
    expect(sdkMock.fetch).toHaveBeenCalledWith(
      "/store/shipping-lines?shipping_class=NORMAL",
      { method: "GET", next: { revalidate: 300 } },
    )
  })

  it("is null on a failure, on a malformed answer and on an empty class (no call)", async () => {
    sdkMock.fetch.mockRejectedValue(new Error("503"))
    expect(await shippingLinesOfClass("NORMAL")).toBeNull()
    sdkMock.fetch.mockResolvedValue("nem objektum")
    expect(await shippingLinesOfClass("NORMAL")).toBeNull()
    sdkMock.fetch.mockClear()
    expect(await shippingLinesOfClass("")).toBeNull()
    expect(sdkMock.fetch).not.toHaveBeenCalled()
  })
})
