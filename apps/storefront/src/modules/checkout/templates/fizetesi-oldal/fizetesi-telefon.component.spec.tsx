import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { szerverFa } from "@lib/teszt/szerver-fa"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))
vi.mock("@lib/data/fulfillment", () => ({
  listCartShippingMethods: vi.fn(async () => [
    { id: "so-haz", service_zone: { fulfillment_set: { type: "shipping" } } },
  ]),
}))
vi.mock("@lib/data/cart", () => ({
  retrieveCartShippingClass: vi.fn(async () => null),
}))
vi.mock("@lib/data/payment", () => ({
  listCartPaymentMethods: vi.fn(async () => []),
  getCartPaymentOptions: vi.fn(async () => null),
}))
vi.mock("@modules/checkout/components/payment", () => ({
  default: () => null,
}))
vi.mock("@modules/checkout/components/aszf-elfogadas", () => ({
  default: () => null,
  AszfProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}))
vi.mock("@modules/checkout/components/discount-code", () => ({
  default: () => null,
}))
// the guard itself is measured in its own spec: here only what the page hands it
vi.mock("@modules/checkout/components/szallitas-megerosites-vedo", () => ({
  default: ({ telefonHianyzik }: { telefonHianyzik?: boolean }) => (
    <span data-testid="vedo" data-telefon={`${!!telefonHianyzik}`} />
  ),
}))

import FizetesiOldal from "./index"

afterEach(cleanup)

const kosar = {
  id: "cart-1",
  currency_code: "huf",
  total: 12500,
  item_subtotal: 9000,
  items: [{ id: "so", title: "Reef Salt", quantity: 1, total: 9000 }],
  shipping_address: { address_1: "Minta utca 12.", city: "Budapest" },
  shipping_methods: [
    { shipping_option_id: "so-haz", name: "GLS", amount: 3500, total: 3500 },
  ],
  payment_collection: null,
} as never

const vedo = async (visszateresMegerositve?: boolean) => {
  render(
    await szerverFa(
      await FizetesiOldal({
        cart: kosar,
        countryCode: "hu",
        visszateresMegerositve,
      }),
    ),
  )
  return screen.getByTestId("vedo").getAttribute("data-telefon")
}

/**
 * THE PHONE GUARD ON THE PAYMENT PAGE (card 125456f5). Red when a courier cart without a number is left on the page, or when a
 * 3-D Secure return (the money already held, the order being placed here) is taken away to the delivery step (barracuda, #1311).
 */
describe("a fizetési oldal telefon-védője", () => {
  it("a courier cart without a number is sent back", async () => {
    expect(await vedo()).toBe("true")
  })

  it("a confirmed 3-D Secure return is not", async () => {
    expect(await vedo(true)).toBe("false")
  })
})
