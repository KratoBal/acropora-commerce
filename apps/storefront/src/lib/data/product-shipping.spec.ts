import { beforeEach, describe, expect, it, vi } from "vitest"

const sdkMock = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock("@lib/config", () => ({ sdk: { client: sdkMock } }))

import {
  kosarSzallitasiSorok,
  productShipping,
  shippingLinesOfClass,
  szallitasiOsztalyValasz,
} from "./product-shipping"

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
 * A KOSAR SZALLITASI SORAI ES ARUOSSZEGE (`/store/shipping-lines`, barracuda 71790): az aruosszeg a BACKENDE, a kirakat nem szamol sajatot. MI PIROSIT: ha a kerdes nem az osztaly es a kosar kodolt azonositojaval menne, vagy
 * gyorsitotarbol (a kosar valtozik); ha egy hibas sor a savba jutna; ha a hiba kivetel lenne; ha tort vagy szoveg aruosszeg szamnak szamitana; ha ures osztalyra vagy kosarra hivas menne ki.
 */
describe("kosarSzallitasiSorok", () => {
  it("asks by the encoded class and cart, without a cache, and reads the backend's goods total", async () => {
    sdkMock.fetch.mockResolvedValue({
      lines: [
        { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
        { role: "NOPE", amount_huf: 1, free_from_huf: null },
      ],
      goods_total_huf: 25990,
    })
    expect(await kosarSzallitasiSorok("NORMAL", "cart 1")).toEqual({
      sorok: [{ role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 }],
      arukOsszege: 25990,
    })
    expect(sdkMock.fetch).toHaveBeenCalledWith(
      "/store/shipping-lines?shipping_class=NORMAL&cart_id=cart%201",
      { method: "GET", cache: "no-store" },
    )
  })

  it("a total that is not a whole number of forints is null, never a number made up here", async () => {
    for (const rossz of [null, undefined, "25990", 12.5, -1]) {
      sdkMock.fetch.mockResolvedValue({ lines: [], goods_total_huf: rossz })
      expect(
        (await kosarSzallitasiSorok("NORMAL", "c"))?.arukOsszege,
      ).toBeNull()
    }
  })

  it("is null on a failure, on a malformed answer and on an empty class or cart (no call)", async () => {
    sdkMock.fetch.mockRejectedValue(new Error("503"))
    expect(await kosarSzallitasiSorok("NORMAL", "c")).toBeNull()
    sdkMock.fetch.mockResolvedValue("nem objektum")
    expect(await kosarSzallitasiSorok("NORMAL", "c")).toBeNull()
    sdkMock.fetch.mockClear()
    expect(await kosarSzallitasiSorok("", "c")).toBeNull()
    expect(await kosarSzallitasiSorok("NORMAL", "")).toBeNull()
    expect(sdkMock.fetch).not.toHaveBeenCalled()
  })
})

/**
 * AZ OSZTALY SORAI KOSAR NELKUL (a fejlec csikja). MI PIROSIT: ha a kerdes nem az osztaly kodolt nevevel es gyorsitotarral (otperc) menne; ha egy hibas sor atjutna; ha a hiba kivetel lenne; ha ures osztalyra hivas menne ki.
 */
describe("shippingLinesOfClass", () => {
  it("asks by the encoded class, cached five minutes, keeps well-formed lines only", async () => {
    sdkMock.fetch.mockResolvedValue({
      lines: [
        { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
        { role: "NOPE", amount_huf: 1, free_from_huf: null },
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

  it("null on failure, on a malformed answer and on an empty class (no call)", async () => {
    sdkMock.fetch.mockRejectedValue(new Error("503"))
    expect(await shippingLinesOfClass("NORMAL")).toBeNull()
    sdkMock.fetch.mockResolvedValue(null)
    expect(await shippingLinesOfClass("NORMAL")).toBeNull()
    sdkMock.fetch.mockClear()
    expect(await shippingLinesOfClass("")).toBeNull()
    expect(sdkMock.fetch).not.toHaveBeenCalled()
  })
})

/**
 * A FIZETES OLDAL ADATA: az osztaly sorai es az utanvet dija (`szallitasiOsztalyValasz`). MI PIROSIT: ha a dij nem a valaszbol jonne; ha tort/negativ/szoveges dij szamnak szamitana; ha a dij hianya a sorokat is elvinne; ha a hiba kivetel lenne.
 */
describe("szallitasiOsztalyValasz", () => {
  it("lines and the cash-on-delivery fee from the answer; a bad fee is null and the lines stay", async () => {
    sdkMock.fetch.mockResolvedValue({
      lines: [{ role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 }],
      cash_on_delivery_fee_huf: 450,
    })
    expect(await szallitasiOsztalyValasz("NORMAL")).toEqual({
      sorok: [{ role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 }],
      utanvetDijHuf: 450,
      fizetesiSzabalyok: null,
      vegyesKosarKartya: null,
      kinaltModok: null,
    })
    for (const rossz of [null, undefined, "450", 4.5, -450]) {
      sdkMock.fetch.mockResolvedValue({
        lines: [],
        cash_on_delivery_fee_huf: rossz,
      })
      expect(
        (await szallitasiOsztalyValasz("NORMAL"))?.utanvetDijHuf,
      ).toBeNull()
    }
  })

  it("null on failure, on a malformed answer, and on an empty class (no call)", async () => {
    sdkMock.fetch.mockRejectedValue(new Error("503"))
    expect(await szallitasiOsztalyValasz("NORMAL")).toBeNull()
    sdkMock.fetch.mockResolvedValue("x")
    expect(await szallitasiOsztalyValasz("NORMAL")).toBeNull()
    sdkMock.fetch.mockClear()
    expect(await szallitasiOsztalyValasz("")).toBeNull()
    expect(sdkMock.fetch).not.toHaveBeenCalled()
  })
})

describe("szallitasiOsztalyValasz: a szabalytabla", () => {
  it("passes the payment roles map through; unknown roles drop that shipping role, a non-object is null", async () => {
    sdkMock.fetch.mockResolvedValue({
      lines: [],
      payment_roles: {
        PICKUP: ["ONLINE_CARD", "PAY_AT_STORE"],
        GLS_NORMAL: ["ONLINE_CARD", "NOPE"],
        FOXPOST: "x",
      },
    })
    expect(
      (await szallitasiOsztalyValasz("NORMAL"))?.fizetesiSzabalyok,
    ).toEqual({
      PICKUP: ["ONLINE_CARD", "PAY_AT_STORE"],
    })
    for (const rossz of [null, undefined, "x", ["ONLINE_CARD"]]) {
      sdkMock.fetch.mockResolvedValue({ lines: [], payment_roles: rossz })
      expect(
        (await szallitasiOsztalyValasz("NORMAL"))?.fizetesiSzabalyok,
      ).toBeNull()
    }
  })
})

/**
 * A VEGYES KOSAR KARTYAJA (acrobot 77636): a valasz `mixed_cart_card` mezoje. MI PIROSIT: ha nem logikai ertek is igennek/nemnek szamitana; ha a hianyzo mezo `false` helyett `null` helyett `true` lenne; ha a hamis igenne valna.
 */
describe("szallitasiOsztalyValasz: a vegyes kosar kartyaja", () => {
  it("the offered options come through one by one; a missing or malformed list is null, not an empty offer", async () => {
    for (const [offered_modes, vart] of [
      [
        ["GLS_HOME", "FOXPOST"],
        ["GLS_HOME", "FOXPOST"],
      ],
      [[], []],
      [undefined, null],
      ["FOXPOST", null],
      [["FOXPOST", 1], null],
    ]) {
      sdkMock.fetch.mockResolvedValue({ lines: [], offered_modes })
      expect((await szallitasiOsztalyValasz("NORMAL"))?.kinaltModok).toEqual(
        vart,
      )
    }
  })

  it("passes a boolean through; absent or not a boolean is null (the page then promises nothing)", async () => {
    for (const [nyers, vart] of [
      [true, true],
      [false, false],
      [undefined, null],
      [null, null],
      ["true", null],
      [1, null],
    ] as const) {
      sdkMock.fetch.mockResolvedValue({ lines: [], mixed_cart_card: nyers })
      expect((await szallitasiOsztalyValasz("NORMAL"))?.vegyesKosarKartya).toBe(
        vart,
      )
    }
  })
})
