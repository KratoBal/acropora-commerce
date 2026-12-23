import { describe, expect, it } from "vitest"

import { gyorsKosarFeltetel } from "./a2-gyors-kosar"

const valtozat = (over: Record<string, unknown> = {}) => ({
  id: "v1",
  manage_inventory: true,
  allow_backorder: false,
  inventory_quantity: 3,
  calculated_price: { calculated_amount: 1990, currency_code: "huf" },
  ...over,
})
const termek = (
  variants: unknown[],
  metadata: Record<string, unknown> | null = null,
) => ({ variants, metadata }) as never

/**
 * A GYORS KOSARBA FELTETELE (A v2 termekoldal kartya). MI PIROSIT: ha tobbvaltozatos termeken allna (melyik valtozat?); ha elfogyott termeken allna; ha egyedi peldanyon allna (annak foglalasi szabalya van);
 * ha 1-nel nagyobb minimummal vagy lepeskozzel allna (a gomb egy darabot tesz, nem a minimumot); ha a rendelesi maximumot nem adna at; ha valtozat nelkuli termeken dobna.
 */
describe("gyorsKosarFeltetel", () => {
  it("a single buyable variant of an ordinary product: yes, with its order maximum", () => {
    expect(gyorsKosarFeltetel(termek([valtozat()]))).toEqual({
      variantId: "v1",
      rendelesiMaximum: null,
    })
    expect(
      gyorsKosarFeltetel(
        termek([valtozat()], { unas_maximum_order_quantity: "5" }),
      ),
    ).toEqual({ variantId: "v1", rendelesiMaximum: 5 })
  })

  it("no: several variants, sold out, a unique piece, no variants", () => {
    expect(
      gyorsKosarFeltetel(termek([valtozat(), valtozat({ id: "v2" })])),
    ).toBeNull()
    expect(
      gyorsKosarFeltetel(termek([valtozat({ inventory_quantity: 0 })])),
    ).toBeNull()
    expect(
      gyorsKosarFeltetel(termek([valtozat()], { unique_piece: true })),
    ).toBeNull()
    expect(gyorsKosarFeltetel(termek([]))).toBeNull()
    expect(
      gyorsKosarFeltetel({ variants: null, metadata: null } as never),
    ).toBeNull()
  })

  it("no: a minimum or a step other than one (the button puts one piece, not the minimum)", () => {
    expect(
      gyorsKosarFeltetel(
        termek([valtozat()], { unas_minimum_order_quantity: "2" }),
      ),
    ).toBeNull()
    expect(
      gyorsKosarFeltetel(
        termek([valtozat()], { unas_order_quantity_step: "3" }),
      ),
    ).toBeNull()
  })

  it("no: a variant without a price, however it is stocked (the shop refuses it in the cart)", () => {
    for (const calculated_price of [
      undefined,
      null,
      { calculated_amount: null },
      { calculated_amount: 0 },
    ])
      expect(
        gyorsKosarFeltetel(termek([valtozat({ calculated_price })])),
      ).toBeNull()
  })

  it("a backorderable or an unmanaged variant is buyable", () => {
    expect(
      gyorsKosarFeltetel(
        termek([valtozat({ inventory_quantity: 0, allow_backorder: true })]),
      ),
    ).not.toBeNull()
    expect(
      gyorsKosarFeltetel(termek([valtozat({ manage_inventory: false })])),
    ).not.toBeNull()
  })
})
