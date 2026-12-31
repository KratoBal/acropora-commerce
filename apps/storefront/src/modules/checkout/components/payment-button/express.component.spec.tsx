import { HttpTypes } from "@medusajs/types"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const paymentFailed = vi.hoisted(() => vi.fn())
const stripe = vi.hoisted(() => ({ confirmPayment: vi.fn() }))
const elements = vi.hoisted(() => ({ submit: vi.fn(async () => ({})) }))
vi.mock("@stripe/react-stripe-js", () => ({
  useStripe: () => stripe,
  useElements: () => elements,
  ExpressCheckoutElement: ({
    onConfirm,
  }: {
    onConfirm: (esemeny: { paymentFailed: typeof paymentFailed }) => void
  }) => (
    <button data-testid="tarca" onClick={() => onConfirm({ paymentFailed })}>
      tárca
    </button>
  ),
}))
const router = vi.hoisted(() => ({ push: vi.fn() }))
const oldal = vi.hoisted(() => ({ szegmens: "hu" }))
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ countryCode: oldal.szegmens }),
  unstable_rethrow: () => {},
}))
vi.mock("@lib/i18n/use-translate", () => ({
  useTranslate: () => (kulcs: string) => kulcs,
}))
vi.mock("@lib/data/cart", () => ({ placeOrder: vi.fn() }))
vi.mock("./kosar-mar-leadva", () => ({
  kosarMarLeadva: vi.fn(async () => ({ leadva: false })),
}))
vi.mock("./index", () => ({
  visszateresiCim: () => "https://bolt.test/vissza",
}))
const inditas = vi.hoisted(() => vi.fn())
vi.mock("@lib/data/stripe", () => ({
  inditsStripeKozosFizetest: inditas,
  stripeVisszarendezes: vi.fn(),
}))

import ExpressFizetes from "./express"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  oldal.szegmens = "hu"
})

const kosar = {
  id: "cart-1",
  total: 59980,
  shipping_address: { country_code: "hu" },
} as unknown as HttpTypes.StoreCart

const nyom = () => {
  const onHiba = vi.fn()
  render(
    <ExpressFizetes
      cart={kosar}
      vegyes
      tiltva={false}
      onAllapot={vi.fn()}
      onHiba={onHiba}
    />,
  )
  fireEvent.click(screen.getByTestId("tarca"))
  return { onHiba }
}

/**
 * THE EXPRESS BUTTON AND A REFUSED CARD START (6f5b8911). What must fail: the wallet sheet left open; a sold unique piece
 * answered by a sentence instead of the cart page; a confirmation after a refused start.
 */
describe("ExpressFizetes, refused card start", () => {
  it.each(["hu", "en-hu"])(
    "a sold unique piece: the sheet closes and the buyer goes to the cart with the piece (%s page)",
    async (szegmens) => {
      oldal.szegmens = szegmens
      inditas.mockResolvedValue({
        ok: false,
        uzenet: "x",
        elkelt: [{ title: "Egyedi korall", handle: "egyedi-korall" }],
      })
      const { onHiba } = nyom()

      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith(
          `/${szegmens}/cart?elkelt=egyedi-korall`,
        ),
      )
      expect(paymentFailed).toHaveBeenCalledWith({ reason: "fail" })
      expect(onHiba).not.toHaveBeenCalledWith("x")
      expect(stripe.confirmPayment).not.toHaveBeenCalled()
    },
  )

  // 6007ea6d
  it("the total on the page goes with the start; a call that never reaches the shop closes the sheet with a sentence", async () => {
    inditas.mockRejectedValue(new Error("x"))
    const { onHiba } = nyom()

    await waitFor(() =>
      expect(onHiba).toHaveBeenCalledWith("checkoutPayment.errStalePage"),
    )
    expect(inditas).toHaveBeenCalledWith("cart-1", 59980)
    expect(paymentFailed).toHaveBeenCalledWith({ reason: "fail" })
    expect(stripe.confirmPayment).not.toHaveBeenCalled()
  })

  it("any other refusal: the sheet closes and the sentence shows, no redirect", async () => {
    inditas.mockResolvedValue({ ok: false, uzenet: "nincs elég" })
    const { onHiba } = nyom()

    await waitFor(() => expect(onHiba).toHaveBeenCalledWith("nincs elég"))
    expect(paymentFailed).toHaveBeenCalledWith({ reason: "fail" })
    expect(router.push).not.toHaveBeenCalled()
  })
})
