import { afterEach, describe, expect, it, vi } from "vitest"

const sdk = vi.hoisted(() => ({
  client: { fetch: vi.fn() },
  store: { cart: { update: vi.fn(async () => ({})) } },
}))
vi.mock("@lib/config", () => ({ sdk }))
vi.mock("./cookies", () => ({
  getAuthHeaders: vi.fn(async () => ({ authorization: "Bearer x" })),
  getCacheOptions: vi.fn(async () => ({})),
  getCacheTag: vi.fn(async () => "carts"),
  getCartId: vi.fn(async () => "cart_1"),
  removeCartId: vi.fn(),
  setCartId: vi.fn(),
}))
vi.mock("./regions", () => ({ getRegion: vi.fn() }))
vi.mock("next/cache", () => ({ updateTag: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))

import {
  MEGJEGYZES_MENTES_HIBA,
  TELEFON_MENTES_HIBA,
} from "@lib/util/penztar-uzenet"

import compareAddresses from "@lib/util/compare-addresses"

import { mentsMegjegyzeseket, mentsSzallitasiTelefont } from "./cart"

afterEach(() => vi.clearAllMocks())

/**
 * A MEGJEGYZESEK MENTESE (kartya d3b54954). MI PIROSIT: ha nem a sajat
 * hatter-vegpontra menne (a nyers kosar-frissites a tobbi metaadatot is
 * irhatna); ha a hiba dobaskent szokne ki a szallitasi lepesbe.
 */
describe("mentsMegjegyzeseket", () => {
  it("a saját végpontra küldi, csak a két mezőt", async () => {
    sdk.client.fetch.mockResolvedValueOnce({
      customer_note: "x",
      carrier_note: null,
    })
    expect(await mentsMegjegyzeseket("cart_1", { customer_note: "x" })).toEqual(
      { ok: true },
    )
    expect(sdk.client.fetch).toHaveBeenCalledWith("/store/cart-notes/cart_1", {
      method: "POST",
      body: { customer_note: "x" },
      headers: { authorization: "Bearer x" },
    })
  })

  it("a hiba magyar üzenet, nem dobás, és a szótár-kulcsa is jön", async () => {
    sdk.client.fetch.mockRejectedValueOnce(new Error("409"))
    expect(await mentsMegjegyzeseket("cart_1", { customer_note: "x" })).toEqual(
      {
        ok: false,
        uzenet: MEGJEGYZES_MENTES_HIBA,
        kod: "checkoutShipping.errorNoteSave",
      },
    )
  })
})

// card 125456f5: the phone asked for at the delivery step is written on the delivery address, the rest of the address unchanged
describe("mentsSzallitasiTelefont", () => {
  it("writes the number on the delivery address and keeps the other fields", async () => {
    sdk.client.fetch.mockResolvedValueOnce({
      cart: {
        id: "cart_1",
        shipping_address: {
          first_name: "Anna",
          last_name: "Proba",
          address_1: "Fő utca 1.",
          postal_code: "1111",
          city: "Budapest",
          country_code: "hu",
          metadata: { a: 1 },
        },
      },
    })
    expect(
      await mentsSzallitasiTelefont("cart_1", " +36 20 123 4567 "),
    ).toEqual({ ok: true })
    expect(sdk.store.cart.update).toHaveBeenCalledWith(
      "cart_1",
      {
        shipping_address: {
          first_name: "Anna",
          last_name: "Proba",
          address_1: "Fő utca 1.",
          address_2: "",
          company: "",
          postal_code: "1111",
          city: "Budapest",
          country_code: "hu",
          province: "",
          phone: "+36 20 123 4567",
          metadata: { a: 1 },
        },
      },
      {},
      { authorization: "Bearer x" },
    )
  })

  it("writes nothing for what is not a phone number, and a failed write is a sentence, not a throw", async () => {
    sdk.client.fetch.mockResolvedValue({
      cart: { id: "cart_1", shipping_address: { country_code: "hu" } },
    })
    expect((await mentsSzallitasiTelefont("cart_1", "12")).ok).toBe(false)
    expect(sdk.store.cart.update).not.toHaveBeenCalled()
    sdk.store.cart.update.mockRejectedValueOnce(new Error("500"))
    expect(await mentsSzallitasiTelefont("cart_1", "06201234567")).toEqual({
      ok: false,
      uzenet: TELEFON_MENTES_HIBA,
      kod: "checkoutShipping.errorPhoneSave",
    })
  })

  // barracuda, #1311: the "same as billing" box stays on only if the two addresses still compare equal after the save
  const cim = {
    first_name: "Anna",
    last_name: "Proba",
    address_1: "Fő utca 1.",
    company: null,
    postal_code: "1111",
    city: "Budapest",
    country_code: "hu",
    province: null,
    phone: null,
  }
  const kuldott = () =>
    (sdk.store.cart.update.mock.calls[0] as unknown[])[1] as {
      shipping_address: Record<string, unknown>
      billing_address?: Record<string, unknown>
    }

  it("equal addresses get the number on both, and still compare equal; the billing tax id stays", async () => {
    sdk.client.fetch.mockResolvedValueOnce({
      cart: {
        id: "cart_1",
        shipping_address: { id: "a1", ...cim },
        billing_address: {
          id: "a2",
          ...cim,
          metadata: { tax_id: "12345678-1-42" },
        },
      },
    })
    await mentsSzallitasiTelefont("cart_1", "+36201234567")
    const { shipping_address, billing_address } = kuldott()
    expect(billing_address!.phone).toBe("+36201234567")
    expect(billing_address!.metadata).toEqual({ tax_id: "12345678-1-42" })
    expect(compareAddresses(shipping_address, billing_address!)).toBe(true)
  })

  it("a different billing address is not touched", async () => {
    sdk.client.fetch.mockResolvedValueOnce({
      cart: {
        id: "cart_1",
        shipping_address: { id: "a1", ...cim },
        billing_address: { id: "a2", ...cim, address_1: "Másik utca 2." },
      },
    })
    await mentsSzallitasiTelefont("cart_1", "+36201234567")
    expect(kuldott().shipping_address.phone).toBe("+36201234567")
    expect(kuldott()).not.toHaveProperty("billing_address")
  })
})
