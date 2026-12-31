import { HttpTypes } from "@medusajs/types"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const stripeData = vi.hoisted(() => ({
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))
vi.mock("@lib/data/stripe", () => ({
  valasszKartyatVegyesKosarra: vi.fn().mockResolvedValue({ ok: true }),
  inditsStripeKozosFizetest: stripeData.inditsStripeKozosFizetest,
  stripeVisszarendezes: stripeData.stripeVisszarendezes,
  jelentKartyaElutasitast: vi.fn().mockResolvedValue(undefined),
}))
const lap = vi.hoisted(() => ({ countryCode: "hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: lap.countryCode }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=payment"),
  unstable_rethrow: () => {},
}))
const cartMock = vi.hoisted(() => ({
  mentsRendelesiNyelvet: vi.fn(),
  rogzitsAszfElfogadast: vi.fn(),
  placeOrder: vi.fn(),
}))
vi.mock("@lib/data/cart", () => ({
  initiatePaymentSession: vi.fn().mockResolvedValue({ ok: true }),
  placeOrder: cartMock.placeOrder,
  mentsRendelesiNyelvet: cartMock.mentsRendelesiNyelvet,
  rogzitsAszfElfogadast: cartMock.rogzitsAszfElfogadast,
}))
const stripeMock = vi.hoisted(() => ({
  confirmPayment: vi.fn(),
}))
vi.mock("@lib/data/payment", () => ({
  egyeztesdAzUtanvetDijat: vi
    .fn()
    .mockResolvedValue({ ok: true, dij: 0, valasztottSzerep: "ONLINE_CARD" }),
}))
vi.mock("@lib/util/stripe-kulcs", () => ({
  STRIPE_PUBLIKUS_KULCS: "pk_test_helyi_proba",
}))
// a Stripe csonkjai: a gyors fizetes `ready` esemenye egy Apple Pay-es eszkozt mond
const tarca = vi.hoisted(() => ({ van: true, paymentFailed: vi.fn() }))
vi.mock("@stripe/react-stripe-js", async () => {
  const { useEffect } = await import("react")
  return {
    PaymentElement: () => <div data-testid="stripe-kartyamezo" />,
    ExpressCheckoutElement: ({
      onReady,
      onConfirm,
    }: {
      onReady: (e: unknown) => void
      onConfirm: (e: unknown) => void
    }) => {
      useEffect(() => {
        onReady({
          elementType: "expressCheckout",
          availablePaymentMethods: tarca.van
            ? {
                applePay: true,
                googlePay: false,
                link: false,
                paypal: false,
                amazonPay: false,
                klarna: false,
              }
            : undefined,
        })
      }, [onReady])
      return (
        <button
          data-testid="stripe-express"
          onClick={() => onConfirm({ paymentFailed: tarca.paymentFailed })}
        />
      )
    },
    useStripe: () => stripeMock,
    useElements: () => ({ getElement: () => null, submit: async () => ({}) }),
  }
})

import { AszfProvider } from "@modules/checkout/components/aszf-elfogadas"
import AszfNegyzet from "@modules/checkout/components/aszf-elfogadas"
import { StripeContext } from "@modules/checkout/components/payment-wrapper/stripe-wrapper"
import { PENZTAR_CTA_HELY } from "@modules/checkout/components/rendelesed"

import Payment from "./index"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  lap.countryCode = "hu"
  tarca.van = true
})

const STRIPE = "pp_stripe_stripe"
const COD = "pp_acropora_cod"
const CARD_MODE = { id: STRIPE, role: "ONLINE_CARD" as const }
const COD_MODE = { id: COD, role: "COD" as const }

/** A gift card left 100 Ft to pay. */
const cartLeft = (sessions: object[] = []) =>
  ({
    id: "cart-1",
    email: "vevo@example.test",
    total: 100,
    currency_code: "huf",
    credit_lines: [{ reference: "gift_card", amount: 13390, metadata: {} }],
    shipping_address: { id: "a1", country_code: "hu" },
    billing_address: { id: "a2", country_code: "hu" },
    shipping_methods: [{ id: "sm-1" }],
    payment_collection: { payment_sessions: sessions },
  }) as unknown as HttpTypes.StoreCart

const page = (
  modes: (typeof CARD_MODE | typeof COD_MODE)[],
  cardMinimum: number | null,
  cart = cartLeft(),
) =>
  render(
    <StripeContext.Provider value={true}>
      <AszfProvider>
        <Payment
          cart={cart}
          oldal
          halasztott
          cardMinimum={cardMinimum}
          availablePaymentMethods={modes.map(({ id }) => ({ id }))}
          engedelyezettModok={modes}
        />
        <AszfNegyzet />
        <div id={PENZTAR_CTA_HELY} />
      </AszfProvider>
    </StripeContext.Provider>,
  )

const choose = (id: string) =>
  act(async () => {
    fireEvent.click(screen.getByTestId(`fizetesi-mod-${id}`))
  })

/*
  UNDER THE CARD MINIMUM (card 653aa9cd). MI PIROSÍT: ha a kártya választható maradna és mezőt nem adna; ha a vevő nem
  tudná meg az okot és a teendőt; ha érvényes fizetés nélkül a gomb aktív lenne.
*/
describe("less left to pay than a card can pay", () => {
  it("the card cannot be chosen, the sentence points to another method", async () => {
    page([CARD_MODE, COD_MODE], 175)
    await choose(STRIPE)

    expect(screen.queryByTestId("stripe-kartyamezo")).toBeNull()
    expect(screen.queryByTestId("stripe-express")).toBeNull()
    expect(screen.getByTestId("card-below-minimum")).toHaveTextContent(
      /175\s*Ft alatt nem lehet fizetni\. Válassz másik fizetési módot\./,
    )
    expect(screen.getByTestId("submit-payment-button")).toBeDisabled()

    await choose(COD)
    await act(async () => {
      fireEvent.click(screen.getByTestId("aszf-pipa"))
    })
    expect(screen.getByTestId("submit-payment-button")).toBeEnabled()
  })

  it("with the card as the only method it asks for another delivery or one more item", () => {
    page([CARD_MODE], 175)

    expect(screen.getByTestId("card-below-minimum")).toHaveTextContent(
      "Válassz másik szállítási módot, vagy tegyél még valamit a kosárba.",
    )
    expect(screen.getByTestId("submit-payment-button")).toBeDisabled()
    expect(screen.queryByTestId("submit-order-button")).toBeNull()
  })

  it("a card chosen before the gift card gives no field and no order button", () => {
    page(
      [CARD_MODE],
      175,
      cartLeft([
        { id: "ps-1", provider_id: STRIPE, status: "pending", data: {} },
      ]),
    )

    expect(screen.queryByTestId("stripe-kartyamezo")).toBeNull()
    expect(screen.queryByTestId("submit-order-button")).toBeNull()
    expect(screen.getByTestId("submit-payment-button")).toBeDisabled()
  })

  it("at or above the minimum the card works as before", async () => {
    page([CARD_MODE], null)
    await choose(STRIPE)

    expect(screen.getByTestId("stripe-kartyamezo")).toBeInTheDocument()
    expect(screen.queryByTestId("card-below-minimum")).toBeNull()
  })
})
