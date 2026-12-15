import { HttpTypes } from "@medusajs/types"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  initiatePaymentSession: vi.fn(),
  placeOrder: vi.fn(),
  push: vi.fn(),
}))
vi.mock("@lib/data/stripe", () => ({
  valasszKartyatVegyesKosarra: vi.fn().mockResolvedValue({ ok: true }),
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: adat.push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=payment"),
}))
vi.mock("@lib/data/cart", () => ({
  initiatePaymentSession: adat.initiatePaymentSession,
  placeOrder: adat.placeOrder,
  mentsRendelesiNyelvet: vi.fn(),
  rogzitsAszfElfogadast: vi.fn(),
}))
vi.mock("@lib/data/payment", () => ({
  egyeztesdAzUtanvetDijat: vi
    .fn()
    .mockResolvedValue({ ok: true, dij: 450, valasztottSzerep: "COD" }),
}))

import AszfNegyzet, {
  AszfProvider,
} from "@modules/checkout/components/aszf-elfogadas"
import { PENZTAR_CTA_HELY } from "@modules/checkout/components/rendelesed"
import { A2Provider } from "@modules/common/a2-context"

import Payment from "./index"

afterEach(cleanup)
beforeEach(() => {
  adat.initiatePaymentSession.mockReset()
  adat.initiatePaymentSession.mockResolvedValue({ ok: true })
  adat.placeOrder.mockReset()
  adat.push.mockReset()
  window.HTMLElement.prototype.scrollIntoView = vi.fn()
})

const kosar = () =>
  ({
    id: "cart-1",
    currency_code: "huf",
    email: "vevo@example.test",
    shipping_address: { id: "a1", country_code: "hu" },
    billing_address: { id: "a2", country_code: "hu" },
    shipping_methods: [{ id: "sm-1" }],
    payment_collection: { payment_sessions: [] },
  }) as unknown as HttpTypes.StoreCart

const rajzol = async (a2: boolean) => {
  render(
    <A2Provider ertek={a2}>
      <AszfProvider>
        <Payment
          cart={kosar()}
          oldal
          halasztott
          availablePaymentMethods={[{ id: "pp_acropora_cod" }]}
          engedelyezettModok={[{ id: "pp_acropora_cod", role: "COD" }]}
        />
        <AszfNegyzet />
        <div id={PENZTAR_CTA_HELY} data-testid="cta-hely" />
      </AszfProvider>
    </A2Provider>,
  )
  fireEvent.click(screen.getByText("Utánvét"))
  return (await screen.findByTestId(
    "submit-payment-button",
  )) as HTMLButtonElement
}

/**
 * A SZURKE "TOVABB" GOMB MEGMONDJA, MIERT SZURKE (Picasso 73067). MI PIROSIT: ha az A v2-ben a pipa nelkuli gomb `disabled` marad (nem kattinthato, nem mond semmit); ha nem `aria-disabled`; ha a kattintas nem a
 * jelolonegyzetre gorget es fokuszal, vagy nem irja ki a teendot; ha a kattintas ilyenkor leadna / tovabbvinne a rendelest; ha a pipa utan a jelzes ott marad, vagy a gomb tiltva marad; ha a kapcsolo nelkuli
 * oldal valtozna (ott a gomb `disabled`, jelzes nincs).
 */
describe("a pipa nélküli 'Tovább az ellenőrzéshez' gomb", () => {
  it("without the switch: a plain disabled button, no prompt", async () => {
    const gomb = await rajzol(false)
    expect(gomb.disabled).toBe(true)
    expect(gomb.getAttribute("aria-disabled")).toBeNull()
    expect(screen.queryByTestId("aszf-jelzes")).toBeNull()
  })

  it("with the switch: aria-disabled, a click scrolls to the box, focuses it and says what to do; nothing is submitted; ticking clears it", async () => {
    const gomb = await rajzol(true)
    expect(gomb.disabled).toBe(false)
    expect(gomb.getAttribute("aria-disabled")).toBe("true")
    expect(screen.queryByTestId("aszf-jelzes")).toBeNull()
    await act(async () => {
      fireEvent.click(gomb)
    })
    expect(screen.getByTestId("aszf-jelzes").textContent).toBe(
      "Az ellenőrzéshez fogadd el a feltételeket a jelölőnégyzettel.",
    )
    expect(screen.getByTestId("aszf-jelzes").getAttribute("role")).toBe("alert")
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByTestId("aszf-pipa"))
    // a kattintas NEM visz tovabb: se atiranyitas az ellenorzo lepesre, se rendeles
    expect(adat.push).not.toHaveBeenCalled()
    expect(adat.placeOrder).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByTestId("aszf-pipa"))
    })
    await waitFor(() => expect(screen.queryByTestId("aszf-jelzes")).toBeNull())
    expect(
      screen.getByTestId("submit-payment-button").getAttribute("aria-disabled"),
    ).toBeNull()
  })
})
