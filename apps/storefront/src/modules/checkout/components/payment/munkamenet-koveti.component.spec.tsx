import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/stripe", () => ({
  valasszKartyatVegyesKosarra: vi.fn().mockResolvedValue({ ok: true }),
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=payment"),
}))

vi.mock("@lib/data/cart", () => ({
  initiatePaymentSession: vi.fn().mockResolvedValue({ ok: true }),
}))

vi.mock("@lib/data/payment", () => ({
  egyeztesdAzUtanvetDijat: vi
    .fn()
    .mockResolvedValue({ ok: true, dij: 450, valasztottSzerep: "COD" }),
}))

import Payment from "./index"

afterEach(cleanup)

/*
  THE CHOICE FOLLOWS THE SESSION WHEN THE SESSION GOES (0a1b0ee6, image case F on the test storefront 2026-12-14): cash on
  delivery chosen, then a gift card covering part of the cart; the backend dropped the cash-on-delivery session and its fee, the
  page kept the option marked and "Tovább" open, so the order would have gone without its fee. WHAT TURNS THIS RED: the option
  still marked, or "Tovább" still open, after the cart comes back without the session; and the other direction: a session that is
  still there losing its mark.
*/
const COD = "pp_acropora_cod"

function kosar(session: boolean) {
  return {
    id: "cart-1",
    currency_code: "huf",
    email: "vevo@example.test",
    shipping_address: { id: "addr-1", country_code: "hu" },
    billing_address: { id: "addr-2", country_code: "hu" },
    shipping_methods: [{ id: "sm-1" }],
    payment_collection: {
      payment_sessions: session
        ? [{ id: "ps-1", provider_id: COD, status: "pending" }]
        : [],
    },
  } as unknown as HttpTypes.StoreCart
}

const props = {
  availablePaymentMethods: [{ id: COD }],
  engedelyezettModok: [{ id: COD, role: "COD" as const }],
}

const megjelolve = () =>
  screen.getByTestId(`fizetesi-mod-${COD}`).getAttribute("aria-checked")

describe("the payment choice and the cart's session", () => {
  it("drops the mark and closes Tovább when the session is gone", () => {
    const { rerender } = render(<Payment cart={kosar(true)} {...props} />)
    expect(megjelolve()).toBe("true")
    expect(
      screen.getByTestId("submit-payment-button").hasAttribute("disabled"),
    ).toBe(false)

    // the gift card moved the total: the cart comes back from the server without the session
    rerender(<Payment cart={kosar(false)} {...props} />)

    expect(megjelolve()).not.toBe("true")
    expect(
      screen.getByTestId("submit-payment-button").hasAttribute("disabled"),
    ).toBe(true)
  })

  it("keeps the mark while the session stays", () => {
    const { rerender } = render(<Payment cart={kosar(true)} {...props} />)
    rerender(<Payment cart={kosar(true)} {...props} />)
    expect(megjelolve()).toBe("true")
  })

  it("marks the option when a session appears (chosen again)", () => {
    const { rerender } = render(<Payment cart={kosar(false)} {...props} />)
    expect(megjelolve()).not.toBe("true")
    rerender(<Payment cart={kosar(true)} {...props} />)
    expect(megjelolve()).toBe("true")
  })
})
