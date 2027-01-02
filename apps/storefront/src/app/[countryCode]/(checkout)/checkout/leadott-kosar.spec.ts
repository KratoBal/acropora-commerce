import type { ReactElement } from "react"
import { describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
vi.mock("@lib/data/cart", () => ({
  retrieveCart: vi.fn(async () => ({ id: "cart_1", items: [{ id: "i1" }] })),
}))
vi.mock("@lib/data/leadott-kosar", () => ({
  sajatKosarLeadva: vi.fn(async () => true),
}))
vi.mock("@modules/checkout/components/leadott-kosar", () => ({
  default: function LeadottKosar() {
    return null
  },
}))

import LeadottKosar from "@modules/checkout/components/leadott-kosar"
import Checkout from "./page"

/** Red when the checkout offers to pay for a cart that is already an order. */
describe("the checkout with a cart that is already an order", () => {
  it("goes on to the confirmation instead of the payment form", async () => {
    const lap = (await Checkout({
      params: Promise.resolve({ countryCode: "hu" }),
      searchParams: Promise.resolve({ step: "payment" }),
    })) as ReactElement
    expect(lap.type).toBe(LeadottKosar)
  })
})
