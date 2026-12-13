import { afterEach, describe, expect, it, vi } from "vitest"

import {
  gtagParameterek,
  MEROKOD_ESEMENY,
  merokodEsemeny,
  metaHivas,
  tisztaEsemeny,
  type MerokodEsemeny,
} from "./merokod-esemenyek"

const tetel = (over: Record<string, unknown> = {}) => ({
  id: "SKU-1",
  name: "Aquaforest Reef Salt 4 kg",
  price: 8990,
  quantity: 2,
  category: "Tengeri só",
  brand: "Aquaforest",
  ...over,
})
const esemeny = (over: Record<string, unknown> = {}): MerokodEsemeny =>
  ({ nev: "add_to_cart", tetelek: [tetel()], value: 17980, ...over }) as never

afterEach(() => vi.unstubAllGlobals())

/**
 * AZ E-KERESKEDELMI ESEMENYEK TISZTA RESZE (dc8cabd2, acrobot 71656). MI PIROSIT: ha egy fel-ures esemeny (nev, tetel, ar, mennyiseg, vagy a purchase rendelesszama nelkul) kimehetne;
 * ha a GA4 tetel-mezoi, a deviza (HUF) vagy az ertek elcsusznanak; ha a purchase GA4-ben nem kapna transaction_id-t; ha a Meta nem kapna `eventID`-t MINDEN esemenyre, vagy a purchase-e
 * nem a rendelesszam lenne (a szerveroldali dupla-szamolas ellen); ha a Meta nev (ViewContent, AddToCart, InitiateCheckout, Purchase) vagy a tartalom-azonositok eltevednének.
 */
describe("tisztaEsemeny", () => {
  it("a well-formed event passes, with rounded whole-forint numbers", () => {
    const e = tisztaEsemeny(
      esemeny({
        tetelek: [tetel({ price: 8990.4, quantity: 2 })],
        value: 17980.2,
      }),
    )
    expect(e?.tetelek[0]).toMatchObject({ price: 8990, quantity: 2 })
    expect(e?.value).toBe(17980)
  })

  it("an unknown name, no item, a nameless/priceless/zero-quantity item, or a bad value is nothing", () => {
    for (const rossz of [
      null,
      undefined,
      "x",
      esemeny({ nev: "page_view" }),
      esemeny({ tetelek: [] }),
      esemeny({ tetelek: "nem lista" }),
      esemeny({ tetelek: [tetel({ id: "" })] }),
      esemeny({ tetelek: [tetel({ name: " " })] }),
      esemeny({ tetelek: [tetel({ price: -1 })] }),
      esemeny({ tetelek: [tetel({ price: "100" })] }),
      esemeny({ tetelek: [tetel({ quantity: 0 })] }),
      esemeny({ value: NaN }),
      esemeny({ value: -5 }),
    ])
      expect([rossz, tisztaEsemeny(rossz)]).toEqual([rossz, null])
  })

  it("a bad item is dropped but the good ones stay; at most fifty items", () => {
    const e = tisztaEsemeny(esemeny({ tetelek: [tetel({ id: "" }), tetel()] }))
    expect(e?.tetelek).toHaveLength(1)
    const sok = tisztaEsemeny(
      esemeny({
        tetelek: Array.from({ length: 80 }, (_, i) => tetel({ id: `S${i}` })),
      }),
    )
    expect(sok?.tetelek).toHaveLength(50)
  })

  it("a purchase needs its order number", () => {
    expect(tisztaEsemeny(esemeny({ nev: "purchase" }))).toBeNull()
    expect(
      tisztaEsemeny(esemeny({ nev: "purchase", tranzakcio: "  " })),
    ).toBeNull()
    expect(
      tisztaEsemeny(esemeny({ nev: "purchase", tranzakcio: "1234" }))
        ?.tranzakcio,
    ).toBe("1234")
  })
})

describe("gtagParameterek", () => {
  it("HUF, the value and the GA4 item fields", () => {
    expect(gtagParameterek(esemeny())).toEqual({
      currency: "HUF",
      value: 17980,
      items: [
        {
          item_id: "SKU-1",
          item_name: "Aquaforest Reef Salt 4 kg",
          price: 8990,
          quantity: 2,
          item_category: "Tengeri só",
          item_brand: "Aquaforest",
        },
      ],
    })
  })

  it("only a purchase carries the transaction id; an absent category and brand leave no empty field", () => {
    expect(
      gtagParameterek(esemeny({ nev: "purchase", tranzakcio: "1234" }))
        .transaction_id,
    ).toBe("1234")
    expect(gtagParameterek(esemeny())).not.toHaveProperty("transaction_id")
    const kicsi = gtagParameterek(
      esemeny({ tetelek: [tetel({ category: null, brand: null })] }),
    )
    expect((kicsi.items as Record<string, unknown>[])[0]).not.toHaveProperty(
      "item_category",
    )
    expect((kicsi.items as Record<string, unknown>[])[0]).not.toHaveProperty(
      "item_brand",
    )
  })
})

describe("metaHivas", () => {
  it("the four names, the content ids and the number of pieces", () => {
    const nevek = {
      view_item: "ViewContent",
      add_to_cart: "AddToCart",
      begin_checkout: "InitiateCheckout",
      purchase: "Purchase",
    } as const
    for (const [nev, meta] of Object.entries(nevek)) {
      const h = metaHivas(esemeny({ nev, tranzakcio: "1234" }), "u")
      expect(h.nev).toBe(meta)
      expect(h.parameterek).toMatchObject({
        currency: "HUF",
        value: 17980,
        content_type: "product",
        content_ids: ["SKU-1"],
        num_items: 2,
        content_name: "Aquaforest Reef Salt 4 kg",
        contents: [{ id: "SKU-1", quantity: 2, item_price: 8990 }],
      })
    }
  })

  it("every event has an eventID; the purchase's is the order number, the others' are unique per call", () => {
    expect(
      metaHivas(esemeny({ nev: "purchase", tranzakcio: "1234" }), "u").eventID,
    ).toBe("1234")
    expect(metaHivas(esemeny(), "u1").eventID).toBe("add_to_cart-u1")
    expect(metaHivas(esemeny(), "u2").eventID).not.toBe(
      metaHivas(esemeny(), "u1").eventID,
    )
  })
})

describe("merokodEsemeny", () => {
  it("says it on the window, sends nothing itself", () => {
    const hallgato = vi.fn()
    window.addEventListener(MEROKOD_ESEMENY, hallgato)
    merokodEsemeny(esemeny())
    window.removeEventListener(MEROKOD_ESEMENY, hallgato)
    expect(hallgato).toHaveBeenCalledTimes(1)
    expect((hallgato.mock.calls[0]![0] as CustomEvent).detail.nev).toBe(
      "add_to_cart",
    )
  })
})
