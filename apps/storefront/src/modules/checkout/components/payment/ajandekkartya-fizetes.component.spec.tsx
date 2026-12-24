import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { fireEvent } from "@testing-library/dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/stripe", () => ({
  valasszKartyatVegyesKosarra: vi.fn(),
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))

const initiatePaymentSession = vi.fn()
const push = vi.fn()

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("step=payment"),
}))

vi.mock("@lib/data/cart", () => ({
  initiatePaymentSession: (...args: unknown[]) =>
    initiatePaymentSession(...args),
}))

vi.mock("@lib/data/payment", () => ({
  egyeztesdAzUtanvetDijat: vi.fn(),
}))

import Payment from "./index"

afterEach(cleanup)
beforeEach(() => {
  initiatePaymentSession.mockReset()
  push.mockReset()
})

/** A kártya mindent fizet: a végösszeg nulla, fizetési munkamenet nincs (a jóváírás utáni frissítés eldobta). */
const fedezett = {
  id: "cart-1",
  email: "proba@example.com",
  total: 0,
  currency_code: "huf",
  credit_lines: [{ reference: "gift_card", amount: 11500, metadata: {} }],
  shipping_address: { id: "addr-1", country_code: "hu" },
  billing_address: { id: "addr-2", country_code: "hu" },
  shipping_methods: [{ id: "sm-1" }],
} as unknown as HttpTypes.StoreCart

/*
  MI PIROSÍT: ha a teljes kártyás fedezetnél a „Tovább az ellenőrzéshez" fizetési munkamenetet indít (mérve a teszt
  boltban 2026-12-25-én: üres `provider_id`, „Ezt a fizetési módot nem tudtuk elindítani", a rendelés nem adható le).
*/
describe("az ajándékkártya mindent fizet", () => {
  it("a gomb az ellenőrzésre visz, munkamenet indítása nélkül", async () => {
    render(
      <Payment
        cart={fedezett}
        availablePaymentMethods={[{ id: "pp_system_default" }]}
        engedelyezettModok={[{ id: "pp_system_default", role: "PAY_AT_STORE" }]}
      />,
    )

    fireEvent.click(screen.getByTestId("submit-payment-button"))

    await waitFor(() => expect(push).toHaveBeenCalledTimes(1))
    expect(String(push.mock.calls[0][0])).toContain("step=review")
    expect(initiatePaymentSession).not.toHaveBeenCalled()
  })
})
