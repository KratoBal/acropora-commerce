import { describe, expect, it } from "vitest"

import { kosarTetelUjjlenyomat } from "./kosar-tetelek"

/**
 * A KOSAR UJJLENYOMATA (acrobot 75794): a szallitasi valasztas a kosar tartalmahoz kotott. MI PIROSIT: ha torles, uj termek vagy darabszam-valtozas ugyanazt az ujjlenyomatot adja; ha a sorrend szamit; ha az
 * utanveti dijsor (a fizetesi mod valasztasa teszi a kosarra) mozgatja, mert akkor a fizetesi lepes visszadobna a szallitasira.
 */
describe("a kosár tartalmának ujjlenyomata", () => {
  const a = { id: "li_a", quantity: 1 }
  const b = { id: "li_b", quantity: 2 }

  it("changes when an item is deleted, a new one is added, or a quantity changes", () => {
    const alap = kosarTetelUjjlenyomat([a, b])
    expect(kosarTetelUjjlenyomat([a])).not.toBe(alap)
    expect(kosarTetelUjjlenyomat([a, b, { id: "li_c", quantity: 1 }])).not.toBe(
      alap,
    )
    expect(kosarTetelUjjlenyomat([a, { ...b, quantity: 3 }])).not.toBe(alap)
    // a torolt es ujra betett termek uj tetelazonositot kap: az is valtozas
    expect(kosarTetelUjjlenyomat([a, { id: "li_b2", quantity: 2 }])).not.toBe(
      alap,
    )
  })

  it("does not depend on the order of the items", () => {
    expect(kosarTetelUjjlenyomat([a, b])).toBe(kosarTetelUjjlenyomat([b, a]))
  })

  it("leaves the cash-on-delivery fee line out (the payment choice adds it, and must not unconfirm the shipping choice)", () => {
    const dij = {
      id: "li_fee",
      quantity: 1,
      metadata: { acropora_line_item_kind: "fee" },
    }
    expect(kosarTetelUjjlenyomat([a, b, dij])).toBe(
      kosarTetelUjjlenyomat([a, b]),
    )
  })

  it("an empty or missing cart has an empty fingerprint", () => {
    expect(kosarTetelUjjlenyomat([])).toBe("")
    expect(kosarTetelUjjlenyomat(undefined)).toBe("")
  })
})
