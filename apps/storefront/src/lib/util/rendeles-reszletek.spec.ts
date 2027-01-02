import { describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"

import {
  dijSor,
  fizetesiMod,
  osszesitoSorok,
  termekTetelek,
  vegosszegCimke,
} from "./rendeles-reszletek"

/** A stage elso kirakat-rendelesenek alakja (2026-09-29), szemelyes adat nelkul. */
const RENDELES = {
  items: [
    {
      id: "i1",
      title: "Aquavital Perlonvatta 100g",
      product_title: "Aquavital Perlonvatta 100g",
      quantity: 1,
      total: 1000,
      metadata: {},
    },
    {
      id: "i2",
      title: "Utánvét kezelési díj",
      product_title: null,
      quantity: 1,
      total: 450,
      metadata: {
        fee_type: "cash_on_delivery",
        acropora_line_item_kind: "fee",
      },
    },
  ],
  shipping_methods: [{ name: "GLS házhozszállítás", total: 3500 }],
  total: 4950,
  payment_status: "awaiting",
  payment_collections: [
    { payments: [], payment_sessions: [{ provider_id: "pp_acropora_cod" }] },
  ],
}

/**
 * A RESZLETEK SZAMAI (249:172). MI PIROSIT: ha a dijsor termeknek szamit; ha
 * a fizetesi mod nyers azonositokent jelenik meg, vagy a munkamenetbol nem
 * olvassa ki; ha a vegosszeg "Fizetett"-nek mondja a meg ki nem fizetett
 * rendelest.
 */
describe("a rendelés részleteinek számai", () => {
  it("a díjsor nem termék", () => {
    expect(dijSor(RENDELES.items[1])).toBe(true)
    expect(dijSor(RENDELES.items[0])).toBe(false)
    expect(termekTetelek(RENDELES).map((t) => t.id)).toEqual(["i1"])
  })

  it("az összesítő: Termékek, a díj a saját nevével, a szállítás a módjával", () => {
    expect(osszesitoSorok(RENDELES)).toEqual([
      { cimke: "Termékek", osszeg: 1000 },
      { cimke: "Utánvét kezelési díj", osszeg: 450 },
      { cimke: "GLS házhozszállítás", osszeg: 3500 },
    ])
  })

  // 9e7194e8: the fee line's title is Hungarian; a Hungarian page keeps it, another language names it itself
  it("angol lapon az utánvét díja angolul áll", () => {
    const sorok = osszesitoSorok(RENDELES, translator("en"), "en")
    expect(sorok[1]).toEqual({ cimke: "Cash on delivery fee", osszeg: 450 })
  })

  it("a fizetési mód a pénztár szótárából: kész fizetés, különben a munkamenet", () => {
    expect(fizetesiMod(RENDELES)).toBe("Utánvét")
    expect(
      fizetesiMod({
        payment_collections: [
          {
            payments: [{ provider_id: "pp_system_default" }],
            payment_sessions: [{ provider_id: "pp_acropora_cod" }],
          },
        ],
      }),
    ).toBe("Fizetés átvételkor")
    expect(
      fizetesiMod({
        payment_collections: [
          { payments: [{ provider_id: "pp_acropora_transfer" }] },
        ],
      }),
    ).toBe("Előre utalás")
    expect(
      fizetesiMod({
        payment_collections: [
          { payment_sessions: [{ provider_id: "pp_ismeretlen" }] },
        ],
      }),
    ).toBe("")
  })

  it("a kártyás fizetés a lap nyelvén áll, nem a sablon angol nevén", () => {
    for (const provider_id of [
      "pp_stripe_stripe",
      "pp_medusa-payments_default",
    ]) {
      const rendeles = {
        payment_collections: [{ payments: [{ provider_id }] }],
      }
      expect(fizetesiMod(rendeles)).toBe("Bankkártya")
      expect(fizetesiMod(rendeles, translator("en"))).toBe("Card")
    }
  })

  it("Fizetett összeg csak kifizetett rendelésnél, különben Végösszeg", () => {
    expect(vegosszegCimke("captured")).toBe("Fizetett összeg")
    expect(vegosszegCimke("awaiting")).toBe("Végösszeg")
    expect(vegosszegCimke(null)).toBe("Végösszeg")
  })
})

/**
 * AZ AJÁNDÉKKÁRTYÁVAL FIZETETT RENDELÉS (a teszt #329 alakja). Fizetési gyűjtemény nincs. MI PIROSÍT: az összesítő tételei
 * nem adják ki a végösszeget (hiányzik a kártya sora), vagy a fizetési mód üres.
 */
describe("ajándékkártyával fizetett rendelés", () => {
  const rendeles = {
    items: [{ id: "i1", quantity: 1, total: 8000, metadata: {} }],
    shipping_methods: [{ name: "GLS házhozszállítás", total: 3500 }],
    total: 0,
    credit_lines: [{ reference: "gift_card", amount: 11500 }],
  }

  it("az összesítőben ott a kártya sora, a sorok összege a végösszeg", () => {
    const sorok = osszesitoSorok(rendeles)
    expect(sorok[sorok.length - 1]).toEqual({
      cimke: "Ajándékkártya",
      osszeg: -11500,
    })
    expect(sorok.reduce((s, x) => s + x.osszeg, 0)).toBe(rendeles.total)
  })

  it("a fizetési mód az ajándékkártya", () => {
    expect(fizetesiMod(rendeles)).toBe("Ajándékkártya")
  })

  it("loyalty points: their own name, and the rows add up", () => {
    const pontos = {
      ...rendeles,
      credit_lines: [{ reference: "loyalty_points", amount: 11500 }],
    }
    const sorok = osszesitoSorok(pontos)
    expect(sorok[sorok.length - 1]).toEqual({
      cimke: "Hűségpont",
      osszeg: -11500,
    })
    expect(sorok.reduce((s, x) => s + x.osszeg, 0)).toBe(0)
    expect(fizetesiMod(pontos)).toBe("Hűségpont")
  })
})

describe("visszatérítés egy álló rendelésen", () => {
  const vissza = {
    ...RENDELES,
    credit_lines: [{ reference: "payment_collection", amount: 2500 }],
  }

  it("külön sor magyarázza meg a csökkent végösszeget", () => {
    expect(osszesitoSorok(vissza).at(-1)).toEqual({
      cimke: "Visszatérítve",
      osszeg: -2500,
    })
  })

  it("lemondott rendelésen nincs ilyen sor: a végösszeg a sorokból áll", () => {
    expect(
      osszesitoSorok({ ...vissza, status: "canceled" }).map((s) => s.cimke),
    ).not.toContain("Visszatérítve")
  })
})
