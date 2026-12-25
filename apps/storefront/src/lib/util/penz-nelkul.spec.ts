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
    expect(rendelesPenzNelkulLemondott(rendeles(), "pending_processing")).toBe(
      true,
    )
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
        "closed_unsuccessfully",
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
      expect(rendelesPenzNelkulLemondott(r, "confirmed")).toBe(false)
  })
})
