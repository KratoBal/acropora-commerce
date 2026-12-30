import middlewares from "../middlewares"
import { storeCartMetadata } from "../store-cart-metadata"

/** What the client receives after the middleware, for a route that answers `body`. */
const answered = (body: unknown) => {
  let sent: any
  const res = { json: (value: unknown) => ((sent = value), res) } as any
  const next = jest.fn()
  storeCartMetadata({} as any, res, next)
  expect(next).toHaveBeenCalledTimes(1)
  res.json(body)
  return sent
}

// card de7f8151: the retry-skip mark carries the staff id and the reason
const metadata = {
  acropora_customer_note: "Délután",
  acropora_carrier_note: "Kapukód 12",
  acropora_pickup_retry_skip: { at: "2026-12-25T10:00:00Z", reason: "belső indok", by: "user_staff" },
  aszf_elfogadas: { verzio: "1" },
  unknown_key_of_tomorrow: "x",
}
const allowed = { acropora_customer_note: "Délután", acropora_carrier_note: "Kapukód 12" }

describe("storeCartMetadata", () => {
  it("keeps only the listed keys of a cart, and leaves the rest of the answer", () => {
    const sent = answered({ cart: { id: "c", email: "a@b.hu", metadata } })
    expect(sent).toEqual({ cart: { id: "c", email: "a@b.hu", metadata: allowed } })
    expect(JSON.stringify(sent)).not.toContain("user_staff")
  })

  it("does the same for the cart a line deletion answers, and passes other answers as they are", () => {
    expect(answered({ id: "li", deleted: true, parent: { id: "c", metadata } })).toEqual({ id: "li", deleted: true, parent: { id: "c", metadata: allowed } })
    expect(answered({ cart: { id: "c", metadata: null } })).toEqual({ cart: { id: "c", metadata: null } })
    expect(answered({ message: "Nincs ilyen kosár." })).toEqual({ message: "Nincs ilyen kosár." })
    expect(answered(null)).toBeNull()
  })

  // task bolt-valasz-szukites: an e-mail typed into a cart ties the cart to the record under it
  it("the cart's customer is its number and its address, whatever else was asked for", () => {
    const customer = {
      id: "cus_1",
      email: "a@b.hu",
      first_name: "Anna",
      last_name: "Teszt",
      phone: "+36 1",
      company_name: "X",
      has_account: true,
      metadata: { acropora_customer_number: "7" },
      addresses: [{ address_1: "Utca 1." }],
      groups: [{ id: "g" }],
      field_of_tomorrow: "x",
    }
    const own = { id: "cus_1", email: "a@b.hu" }
    expect(answered({ cart: { id: "c", total: 5, customer } })).toEqual({ cart: { id: "c", total: 5, customer: own } })
    expect(answered({ id: "li", deleted: true, parent: { id: "c", customer } })).toMatchObject({ parent: { customer: own } })
    // the order a finished cart becomes: its customer the same way, its own metadata is not this list's
    expect(answered({ type: "order", order: { id: "o", customer, metadata } })).toEqual({ type: "order", order: { id: "o", customer: own, metadata } })
    expect(answered({ type: "cart", cart: { id: "c", customer }, error: { message: "x" } })).toMatchObject({ cart: { customer: own }, error: { message: "x" } })
    expect(answered({ cart: { id: "c", customer: null } })).toEqual({ cart: { id: "c", customer: null } })
  })

  it("stands on every cart route: a prefix matcher with no method", () => {
    const route = middlewares.routes?.find((entry) => entry.matcher === "/store/carts" && !(entry as any).method && !(entry as any).methods)
    expect(route?.middlewares).toEqual([storeCartMetadata])
  })
})
