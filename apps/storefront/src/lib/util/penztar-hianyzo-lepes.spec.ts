import type { HttpTypes } from "@medusajs/types"
import { describe, expect, it } from "vitest"

import { penztarUrlapKosar } from "./penztar-cim-elovalasztas"
import { cimLepesreVisz, hianyzoLepes } from "./penztar-hianyzo-lepes"

/**
 * WHAT TURNS IT RED: a cart without a billing address counts as ready (the order button then stands grey without a word, measured
 * 2027-01-02 on a telephone order's cart), or a later checkout step opens with it; a ready cart is sent back; in the address form the
 * customer's saved address takes the place of the one agreed on the phone.
 */
const cim = { address_1: "Fő utca 1." }
const kosar = (over: Record<string, unknown> = {}) =>
  ({
    id: "cart_1",
    email: "eva@pelda.hu",
    items: [{ id: "i1", metadata: {} }],
    shipping_address: cim,
    billing_address: cim,
    shipping_methods: [{ id: "sm_1" }],
    payment_collection: { id: "pc_1" },
    ...over,
  }) as unknown as HttpTypes.StoreCart

describe("hianyzoLepes", () => {
  it("a ready cart owes nothing", () => {
    expect(hianyzoLepes(kosar())).toBeNull()
  })

  it.each([
    ["address", { billing_address: null }],
    ["address", { shipping_address: null }],
    ["address", { email: null }],
    ["delivery", { shipping_methods: [] }],
    ["payment", { payment_collection: undefined }],
    // the first owed step is named
    ["address", { billing_address: null, shipping_methods: [] }],
  ])("%s: %o", (lepes, over) => {
    expect(hianyzoLepes(kosar(over))).toBe(lepes)
  })
})

describe("cimLepesreVisz", () => {
  it("a delivery address without a billing one goes to the address step, from any step", () => {
    const kollegae = kosar({ billing_address: null })
    for (const lepes of [undefined, "delivery", "payment", "review"])
      expect(cimLepesreVisz(lepes, kollegae)).toBe(true)
    expect(cimLepesreVisz("address", kollegae)).toBe(false)
  })

  it("a cart with both, or with neither yet, stays where it was opened", () => {
    expect(cimLepesreVisz("delivery", kosar())).toBe(false)
    expect(
      cimLepesreVisz(
        "delivery",
        kosar({ shipping_address: null, billing_address: null }),
      ),
    ).toBe(false)
  })
})

describe("penztarUrlapKosar: a signed-in customer and the colleague's cart", () => {
  const mentett = {
    address_1: "Mentett utca 2.",
    country_code: "hu",
    is_default_shipping: true,
    is_default_billing: true,
  }
  const vevo = {
    id: "cus_1",
    addresses: [mentett],
  } as unknown as HttpTypes.StoreCustomer

  it("keeps the delivery address agreed on the phone, and offers the saved billing one", () => {
    const urlap = penztarUrlapKosar(
      kosar({ billing_address: null }),
      vevo,
      false,
    )
    expect(urlap.shipping_address?.address_1).toBe("Fő utca 1.")
    expect(urlap.billing_address?.address_1).toBe("Mentett utca 2.")
  })

  it("an ordinary cart starts with the saved addresses, as before", () => {
    const urlap = penztarUrlapKosar(kosar(), vevo, false)
    expect(urlap.shipping_address?.address_1).toBe("Mentett utca 2.")
    expect(
      penztarUrlapKosar(
        kosar({ shipping_address: null, billing_address: null }),
        vevo,
        false,
      ).shipping_address?.address_1,
    ).toBe("Mentett utca 2.")
  })
})
