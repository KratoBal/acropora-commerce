import { cleanup, render, screen } from "@testing-library/react"
import { HttpTypes } from "@medusajs/types"
import { afterEach, describe, expect, it, vi } from "vitest"

const elements = vi.hoisted(() => ({ options: [] as unknown[] }))
const stripeBetoltes = vi.hoisted(() => ({ hivasok: [] as unknown[][] }))
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: (props: { options: unknown; children: React.ReactNode }) => {
    elements.options.push(props.options)
    return <div data-testid="elements">{props.children}</div>
  },
}))
vi.mock("@stripe/stripe-js", () => ({
  loadStripe: vi.fn((...args: unknown[]) => {
    stripeBetoltes.hivasok.push(args)
    return Promise.resolve({})
  }),
}))
vi.mock("@lib/util/stripe-kulcs", () => ({
  STRIPE_PUBLIKUS_KULCS: "pk_test_helyi_proba",
}))

import PaymentWrapper from "./index"
import { stripeElementsBeallitas } from "@lib/util/stripe-megjelenes"

afterEach(() => {
  cleanup()
  elements.options.length = 0
})

const kosar = {
  id: "cart-1",
  total: 21950,
  currency_code: "huf",
  payment_collection: { payment_sessions: [] },
} as unknown as HttpTypes.StoreCart

/**
 * A HALASZTOTT KÁRTYAMEZŐ (Balázs 2026-10-01, 1-es út). MI PIROSÍT: ha a
 * vegyes kosár Stripe-ja nem kapna kártyamezőt; ha a mező beállítása eltérne
 * a közös intenttől (összeg, pénznem, csak kártya, kézi levonás); ha egy nem
 * vegyes, munkamenet nélküli kosár is kapna.
 */
describe("PaymentWrapper, vegyes kosár", () => {
  it("halasztott kártyamezőt ad, az intenttel egyező beállítással", () => {
    render(
      <PaymentWrapper cart={kosar} vegyesStripe>
        <span>pénztár</span>
      </PaymentWrapper>,
    )
    expect(screen.getByTestId("elements")).toHaveTextContent("pénztár")
    expect(elements.options).toEqual([
      {
        mode: "payment",
        amount: 2_195_000,
        currency: "huf",
        captureMethod: "manual",
        allowedPaymentMethodTypes: ["card"],
        // a Foundations megjelenés, magyarul (`stripe-megjelenes.ts`)
        ...stripeElementsBeallitas("commerce"),
      },
    ])
  })

  /*
    A kártya mindent fedez: a végösszeg nulla. MI PIROSÍT: ha a Stripe nullát kap, mert arra dob („amount must be greater
    than 0”), és a pénztár helyén hibalap áll (teszt bolt, 2026-12-31). A mező a helyén marad: a pénztár elemei
    Elements-környezetben hívják a Stripe-ot.
  */
  it("nulla végösszegnél sem ad nullát a Stripe-nak", () => {
    render(
      <PaymentWrapper cart={{ ...kosar, total: 0 }} mindigHalasztott>
        <span>pénztár</span>
      </PaymentWrapper>,
    )
    expect(screen.getByTestId("elements")).toHaveTextContent("pénztár")
    expect(elements.options).toMatchObject([{ amount: 1 }])
  })

  // a háttér minimuma alatt a kártya nem választható; a mező ilyenkor sem kap a minimumnál kisebb összeget
  it("a kártya minimuma alatt a Stripe a minimumot kapja", () => {
    render(
      <PaymentWrapper
        cart={{ ...kosar, total: 100 }}
        mindigHalasztott
        kartyaMinimum={175}
      >
        <span>pénztár</span>
      </PaymentWrapper>,
    )
    expect(elements.options).toMatchObject([{ amount: 17_500 }])
  })

  it("az ajándékkártya levétele után a Stripe újra a teljes összeget kapja, a mező cseréje nélkül", () => {
    const wrapper = (total: number) => (
      <PaymentWrapper cart={{ ...kosar, total }} mindigHalasztott>
        <span>pénztár</span>
      </PaymentWrapper>
    )
    const { rerender } = render(wrapper(0))
    const before = screen.getByTestId("elements")

    rerender(wrapper(13490))

    expect(screen.getByTestId("elements")).toBe(before)
    expect(elements.options.at(-1)).toMatchObject({ amount: 1_349_000 })
  })

  it("nem vegyes kosár munkamenet nélkül: nincs kártyamező", () => {
    render(
      <PaymentWrapper cart={kosar}>
        <span>pénztár</span>
      </PaymentWrapper>,
    )
    expect(screen.queryByTestId("elements")).toBeNull()
    expect(screen.getByText("pénztár")).toBeInTheDocument()
  })
})

/*
  A STRIPE FEJLESZTOI ESZKOZKERETE KI (K19, mobil penztar). MI PIROSIT: ha a Stripe.js a fejlesztoi jelveny-kapcsolo nelkul toltodik be (teszt kulccsal a fix
  poziciojú „stripe ›” keret a „Megrendelem” sav felét takarja 390 px-en), vagy a kapcsolo elveszi a connected account beallitast.
*/
describe("a Stripe.js betoltese", () => {
  it("a fejlesztoi eszkozkeret (assistant) ki van kapcsolva", () => {
    expect(stripeBetoltes.hivasok.length).toBeGreaterThan(0)
    expect(stripeBetoltes.hivasok[0]?.[1]).toMatchObject({
      developerTools: { assistant: { enabled: false } },
    })
  })
})
