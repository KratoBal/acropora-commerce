import { describe, expect, it } from "vitest"

import { rendelesPenzNelkulLemondott } from "./penz-nelkul"

/*
  KÁRTYA f1e2f861. MI PIROSÍT: a kuponnal vagy ponttal fedezett, lemondott rendelés "kifizetve" marad; VAGY egy kifizetett,
  lemondott rendelés (a lemondás a végösszegét nullázza) pénz nélkülinek látszik, és a vevő nem hall a visszatérítésről.
*/
const rendeles = (over: Record<string, unknown> = {}) => ({
  status: "canceled",
  payment_status: "captured",
  items: [{ total: 0 }],
  shipping_methods: [{ total: 0 }],
  credit_lines: [],
  ...over,
})

describe("rendelesPenzNelkulLemondott", () => {
  it("kupon fedezte: igaz, akkor is, ha a Medusa a 0 Ft-os gyűjtőt captured-nek mondja", () => {
    expect(
      rendelesPenzNelkulLemondott(rendeles(), {
        status: "pending_processing",
      }),
    ).toBe(true)
  })

  it("pont fedezte: igaz; a sikertelenül lezárt, de le nem mondott is", () => {
    const pontos = rendeles({
      items: [{ total: 5000 }],
      credit_lines: [{ reference: "loyalty_points", amount: 5000 }],
    })
    expect(rendelesPenzNelkulLemondott(pontos, null)).toBe(true)
    expect(
      rendelesPenzNelkulLemondott(
        { ...pontos, status: "pending" },
        { status: "closed_unsuccessfully" },
      ),
    ).toBe(true)
  })

  it("kifizetett rendelés, amit a lemondás nullázott: hamis", () => {
    const fizetett = rendeles({
      items: [{ total: 8000 }],
      credit_lines: [{ reference: "payment_collection", amount: 8000 }],
    })
    expect(rendelesPenzNelkulLemondott(fizetett, null)).toBe(false)
  })

  it("ajándékkártya, visszatérítés, ismeretlen összeg, élő rendelés: hamis", () => {
    for (const r of [
      rendeles({
        items: [{ total: 8000 }],
        credit_lines: [{ reference: "gift_card", amount: 8000 }],
      }),
      rendeles({ payment_status: "refunded" }),
      rendeles({ items: [{}] }),
      rendeles({ items: [], shipping_methods: [] }),
      rendeles({ status: "pending" }),
    ])
      expect(rendelesPenzNelkulLemondott(r, { status: "confirmed" })).toBe(
        false,
      )
  })
})

/*
  A RENDELÉSEK LISTÁJA NEM KAPJA A `credit_lines` SORT (a Medusa 2.24.2 listája eldobja; barracuda mérése, #1253). MI
  PIROSÍT: a listán a ponttal vagy kártyával fizetett rendelés a bolt állapotából jövő összeg nélkül, vagy azt figyelmen
  kívül hagyva ítélődik meg.
*/
describe("a lista rendelése: nincs credit_lines mező", () => {
  const listas = (total: number) => ({
    status: "canceled",
    payment_status: "captured",
    items: [{ total }],
    shipping_methods: [{ total: 0 }],
  })
  const lemondva = { status: "closed_unsuccessfully" }

  it("kupon fedezte: igaz", () => {
    expect(rendelesPenzNelkulLemondott(listas(0), lemondva)).toBe(true)
  })

  it("pont fedezte: a bolt állapotának összegéből igaz, nélküle hamis", () => {
    expect(
      rendelesPenzNelkulLemondott(listas(5000), {
        ...lemondva,
        points_credit: 5000,
      }),
    ).toBe(true)
    expect(rendelesPenzNelkulLemondott(listas(5000), lemondva)).toBe(false)
  })

  it("ajándékkártya fizette: hamis, a saját mondata szól", () => {
    expect(
      rendelesPenzNelkulLemondott(listas(0), {
        ...lemondva,
        gift_card: 8000,
      }),
    ).toBe(false)
  })
})
