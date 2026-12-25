import { describe, expect, it } from "vitest"

import { vegosszeg } from "./lemondott-rendeles"
import { lemondvaCimke, rendelesVegosszeg } from "./penz-nelkul"

/*
  WHAT TURNS THIS RED (card 73146abe): the account showing 0 Ft, or a total that forgets the gift card, the points or the shipping;
  an unknown row counted as zero; an order cancelled in Medusa still labelled by the status it had before.
*/
describe("the total of a cancelled order", () => {
  const rendeles = {
    status: "canceled",
    total: 0,
    items: [{ total: 8000 }, { total: 2000 }],
    shipping_methods: [{ amount: 1500 }],
  }

  it("the account's order carries its credit lines, the list gets the two sums from the shop", () => {
    const credit_lines = [
      { reference: "gift_card", amount: 3000 },
      { reference: "loyalty_points", amount: "500" },
      // the line Medusa zeroes the order with
      { reference: "order", amount: 8000 },
    ]
    expect(rendelesVegosszeg({ ...rendeles, credit_lines }, null)).toBe(8000)
    expect(
      rendelesVegosszeg(rendeles, {
        status: "closed_unsuccessfully",
        gift_card: 3000,
        points_credit: 500,
      }),
    ).toBe(8000)
  })

  it("a row without an amount, or no row at all: the shop's own total", () => {
    const alap = { canceled: true, total: 0 }
    expect(vegosszeg({ ...alap, osszegek: [8000, undefined] })).toBe(0)
    expect(vegosszeg({ ...alap, osszegek: [] })).toBe(0)
  })

  it("an order that is not cancelled keeps the shop's total", () => {
    expect(
      rendelesVegosszeg({ ...rendeles, status: "pending", total: 11400 }, null),
    ).toBe(11400)
  })
})

describe("the label of a cancelled order", () => {
  const allapot = (status: string) => ({
    order_id: "o",
    status,
    label: status,
    updated_at: "2026-12-25",
  })

  it("Lemondva when the business status was left behind or is unknown; Sikertelenül lezárt and a live order stay", () => {
    const cimke = (status: string, uzleti: string | null) =>
      lemondvaCimke({ status }, uzleti ? allapot(uzleti) : null, false)?.status
    expect(cimke("canceled", "pending_processing")).toBe("cancelled")
    expect(cimke("canceled", null)).toBe("cancelled")
    expect(cimke("canceled", "closed_unsuccessfully")).toBe(
      "closed_unsuccessfully",
    )
    expect(cimke("pending", "confirmed")).toBe("confirmed")
  })
})
