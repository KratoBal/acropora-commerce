import { describe, expect, it } from "vitest"

import { termekbolKartya } from "./kartya"

/** MI PIROSIT: egy ar, ami nem a termeklape; egy Kosarba gomb, ahol elobb valtozatot kell valasztani vagy a termek nem veheto meg. */
const valtozat = (
  id: string,
  ar: number | null,
  masik: Record<string, unknown> = {},
) => ({
  id,
  manage_inventory: true,
  allow_backorder: false,
  inventory_quantity: 3,
  calculated_price:
    ar === null
      ? null
      : {
          calculated_amount: ar,
          original_amount: ar,
          currency_code: "huf",
          calculated_price: { price_list_type: null },
        },
  ...masik,
})
const kartya = (variants: unknown[], masik: Record<string, unknown> = {}) =>
  termekbolKartya({
    handle: "amin",
    title: "AMIN",
    thumbnail: "/k.jpg",
    variants,
    ...masik,
  } as never)

describe("a termekkartya", () => {
  it("egy valtozat: ar, rendelheto, azonosito", () => {
    expect(kartya([valtozat("v1", 29990)])).toEqual({
      handle: "amin",
      nev: "AMIN",
      kep: "/k.jpg",
      ar: { most: 29990, eredeti: null },
      rendelheto: true,
      valtozatId: "v1",
    })
  })

  it("tobb valtozat: valasztani kell, es kulonbozo arnal nincs ar", () => {
    expect(kartya([valtozat("v1", 100), valtozat("v2", 200)])).toMatchObject({
      ar: null,
      rendelheto: true,
      valtozatId: null,
    })
    expect(kartya([valtozat("v1", 100), valtozat("v2", 100)])).toMatchObject({
      ar: { most: 100, eredeti: null },
      valtozatId: null,
    })
    expect(kartya([valtozat("v1", 100), valtozat("v2", null)]).ar).toBeNull()
  })

  it("elfogyott vagy ar nelkuli termek nem rendelheto, utanrendelheto igen", () => {
    const nulla = { inventory_quantity: 0 }
    expect(kartya([valtozat("v1", 100, nulla)])).toMatchObject({
      rendelheto: false,
      valtozatId: null,
    })
    expect(
      kartya([valtozat("v1", 100, { ...nulla, allow_backorder: true })]),
    ).toMatchObject({ rendelheto: true, valtozatId: "v1" })
    expect(kartya([valtozat("v1", null)])).toMatchObject({
      ar: null,
      rendelheto: false,
      valtozatId: null,
    })
    expect(kartya([])).toMatchObject({ ar: null, rendelheto: false })
  })

  it("athuzott ar csak akcios arnal, a 30 napos legalacsonyabb arral", () => {
    const akcios = (price_list_type: string | null) =>
      valtozat("v1", 800, {
        metadata: {
          omnibus_lowest_price_30d: JSON.stringify({
            amount: "1000",
            currency: "huf",
            complete: true,
            history_begins: "2026-10-01",
            reduction_start: "2026-12-20",
          }),
        },
        calculated_price: {
          calculated_amount: 800,
          original_amount: 1200,
          currency_code: "huf",
          calculated_price: { price_list_type },
        },
      })
    expect(kartya([akcios("sale")]).ar).toEqual({ most: 800, eredeti: 1000 })
    expect(kartya([akcios(null)]).ar).toEqual({ most: 800, eredeti: null })
  })

  it("kep nelkul az elso termekkep, az nelkul semmi", () => {
    expect(
      kartya([], { thumbnail: null, images: [{ url: "/1.jpg" }] }).kep,
    ).toBe("/1.jpg")
    expect(kartya([], { thumbnail: null }).kep).toBeNull()
  })
})
