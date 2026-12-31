import { afterEach, describe, expect, it, vi } from "vitest"
import type { ReactElement } from "react"

const kosar = vi.hoisted(() => ({ most: null as { id: string } | null }))
vi.mock("server-only", () => ({}))
vi.mock("@lib/i18n/vevoi-forditas", () => ({ vevoiForditas: vi.fn() }))
vi.mock("@lib/data/cart", () => ({
  retrieveCart: vi.fn(async () => kosar.most),
  retrieveCartShippingClass: vi.fn(async () => null),
}))
vi.mock("@lib/data/customer", () => ({
  retrieveCustomer: vi.fn(async () => null),
}))
vi.mock("@lib/data/kosar-foglalas", () => ({ kosarFoglalasai: vi.fn() }))
vi.mock("@lib/data/csomagpont", () => ({
  retrieveFoxpostOption: vi.fn(),
  retrieveGlsModok: vi.fn(),
  retrieveMplModok: vi.fn(),
}))
vi.mock("@lib/data/fulfillment", () => ({
  listCartShippingOptionsFresh: vi.fn(),
}))
vi.mock("@lib/data/product-shipping", () => ({ kosarSzallitasiSorok: vi.fn() }))
vi.mock("@lib/data/cookies", () => ({
  NINCS_KOSAR: "nincs",
  getPenztarUzenet: vi.fn(async (hova: string) =>
    hova === "nincs" ? "masholNemSikerult" : "elengedve",
  ),
}))
vi.mock("@modules/checkout/components/penztar-uzenet", () => ({
  default: function PenztarUzenet() {
    return null
  },
}))
vi.mock("@modules/cart/templates", () => ({ default: () => null }))

import Cart from "./page"

afterEach(() => vi.clearAllMocks())

/** The `fajta` of the sentence the page draws. */
const mondat = async () => {
  const lap = (await Cart({
    params: Promise.resolve({ countryCode: "hu" }),
  })) as ReactElement
  return /"fajta":"(\w+)"/.exec(JSON.stringify(lap))?.[1]
}

/** MI PIROSÍT: kosár nélkül a más böngészőben indított fizetés mondata nem jelenik meg, vagy a kosáré helyett az jön. */
describe("the cart page says what became of a payment", () => {
  it("in a browser without a cart too", async () => {
    kosar.most = null
    expect(await mondat()).toBe("masholNemSikerult")
  })

  it("with a cart it is that cart's own sentence", async () => {
    kosar.most = { id: "cart_1" }
    expect(await mondat()).toBe("elengedve")
  })
})
