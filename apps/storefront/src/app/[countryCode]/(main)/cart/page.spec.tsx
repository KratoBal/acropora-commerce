import { afterEach, describe, expect, it, vi } from "vitest"
import type { ReactElement } from "react"

const kosar = vi.hoisted(() => ({
  most: null as { id: string } | null,
  leadva: false,
}))
vi.mock("@lib/data/leadott-kosar", () => ({
  sajatKosarLeadva: vi.fn(async () => kosar.leadva),
}))
vi.mock("@modules/checkout/components/leadott-kosar", () => ({
  default: function LeadottKosar() {
    return null
  },
}))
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

import LeadottKosar from "@modules/checkout/components/leadott-kosar"
import Cart from "./page"

afterEach(() => {
  kosar.leadva = false
  vi.clearAllMocks()
})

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

/** Red when a cart that is already an order is still drawn as a cart, with its button to pay again. */
describe("the cart page with a cart that is already an order", () => {
  it("goes on to the confirmation instead of the cart", async () => {
    kosar.most = { id: "cart_1" }
    kosar.leadva = true
    const lap = (await Cart({
      params: Promise.resolve({ countryCode: "hu" }),
    })) as ReactElement
    expect(lap.type).toBe(LeadottKosar)
  })
})
