import { HttpTypes } from "@medusajs/types"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const stripeData = vi.hoisted(() => ({
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))
vi.mock("@lib/data/stripe", () => ({
  valasszKartyatVegyesKosarra: vi.fn().mockResolvedValue({ ok: true }),
  inditsStripeKozosFizetest: stripeData.inditsStripeKozosFizetest,
  stripeVisszarendezes: stripeData.stripeVisszarendezes,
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
import { A2Provider } from "@modules/common/a2-context"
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

const kosar = () =>
  ({
    id: "cart-1",
    email: "vevo@example.test",
    total: 45190,
    currency_code: "huf",
    shipping_address: { id: "a1", country_code: "hu" },
    billing_address: { id: "a2", country_code: "hu" },
    shipping_methods: [{ id: "sm-1" }],
    payment_collection: {
      payment_sessions: [
        { id: "ps-1", provider_id: STRIPE, status: "pending", data: {} },
      ],
    },
  }) as unknown as HttpTypes.StoreCart

const oldal = (
  a2: boolean,
  over: Record<string, unknown> = {},
  modok = [STRIPE],
) =>
  render(
    <A2Provider ertek={a2}>
      <StripeContext.Provider value={true}>
        <AszfProvider>
          <Payment
            cart={{ ...kosar(), ...over } as HttpTypes.StoreCart}
            oldal
            halasztott
            availablePaymentMethods={modok.map((id) => ({ id }))}
            engedelyezettModok={modok.map((id) => ({
              id,
              role: "ONLINE_CARD",
            }))}
          />
          <AszfNegyzet />
          <div id={PENZTAR_CTA_HELY} data-testid="cta-hely" />
        </AszfProvider>
      </StripeContext.Provider>
    </A2Provider>,
  )

/**
 * A KARTYAS LEADO GOMB AZ A v2-BEN (Picasso 73123: az aria-disabled + magyarazo mondat minta a LEADO gombra). MI PIROSIT: ha az A v2-ben a pipa nelkuli leado gomb `disabled` (nem kattinthato, nem mond semmit); ha a
 * kattintas fizetest inditana a pipa nelkul; ha nem gorget / fokuszal a pipara es nem irja ki a teendot; ha a regi sargarez negyszog marad (a kozos narancs gomb kell); ha a kapcsolo nelkuli oldal valtozna (disabled,
 * a regi 12 px-es mondat).
 */
describe("a kártyás leadó gomb pipa nélkül", () => {
  beforeEach(() => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })

  it("without the switch: disabled, the old square heritage button, the old static sentence", async () => {
    oldal(false)
    const gomb = (await screen.findByTestId(
      "submit-order-button",
    )) as HTMLButtonElement
    expect(gomb.disabled).toBe(true)
    expect(gomb.getAttribute("aria-disabled")).toBeNull()
    expect(gomb.className).toContain("!bg-acr-heritage")
    expect(screen.getByTestId("aszf-hianyzik")).toBeInTheDocument()
    expect(screen.queryByTestId("aszf-jelzes")).toBeNull()
  })

  it.each([
    ["address", { billing_address: null }],
    ["delivery", { shipping_methods: [] }],
  ])(
    "a step still owed (%s): no order button, the page says what is missing and leads there",
    async (lepes, over) => {
      oldal(true, over)
      expect(await screen.findByTestId("hianyzo-lepes-gomb")).toHaveAttribute(
        "href",
        expect.stringContaining(`/checkout?step=${lepes}`),
      )
      expect(screen.queryByTestId("submit-order-button")).toBeNull()
      // not in the phone's fixed bar beside the total
      expect(screen.queryByTestId("stripe-cta-sav")).toBeNull()
      expect(screen.queryByTestId("submit-payment-button")).toBeNull()
    },
  )

  it("no delivery method, so no payment method is offered either: only the missing step is said", async () => {
    oldal(true, { shipping_methods: [] }, [])
    expect(await screen.findByTestId("hianyzo-lepes-gomb")).toHaveAttribute(
      "href",
      expect.stringContaining("/checkout?step=delivery"),
    )
    expect(screen.queryByTestId("nincs-fizetesi-mod")).toBeNull()
  })

  it("with the switch: the shared orange button, aria-disabled, a click scrolls to the box, focuses it and says what to do, and starts no payment; ticking clears it", async () => {
    oldal(true)
    const gomb = (await screen.findByTestId(
      "submit-order-button",
    )) as HTMLButtonElement
    expect(gomb.disabled).toBe(false)
    expect(gomb.getAttribute("aria-disabled")).toBe("true")
    expect(gomb.className).toContain("bg-tk-accent")
    expect(gomb.className).not.toContain("acr-heritage")
    expect(screen.queryByTestId("aszf-hianyzik")).toBeNull()
    expect(screen.queryByTestId("aszf-jelzes")).toBeNull()
    await act(async () => {
      fireEvent.click(gomb)
    })
    expect(screen.getByTestId("aszf-jelzes").textContent).toBe(
      "Az ellenőrzéshez fogadd el a feltételeket a jelölőnégyzettel.",
    )
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByTestId("aszf-pipa"))
    expect(stripeData.inditsStripeKozosFizetest).not.toHaveBeenCalled()
    expect(stripeMock.confirmPayment).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByTestId("aszf-pipa"))
    })
    expect(screen.queryByTestId("aszf-jelzes")).toBeNull()
    expect(
      screen.getByTestId("submit-order-button").getAttribute("aria-disabled"),
    ).toBeNull()
  })
})
