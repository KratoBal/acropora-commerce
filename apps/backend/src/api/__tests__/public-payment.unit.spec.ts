import middlewares from "../middlewares"
import { storePaymentCollection, withPublicPayments } from "../public-payment"
import { storeCartMetadata } from "../store-cart-metadata"
import { storeOrderMetadata } from "../store-order-metadata"

/*
  WHAT TURNS THIS RED: anything of a payment session or a payment beyond the listed keys in an answer of the store (a cart, a line's deletion, an order, the
  order list, the customer's own orders, a payment collection); the two values the card form and the bank's return work with missing; a route
  family left without the filter.
*/
const PRIVATE = "csak-a-szervernek"
const session = {
  id: "ps_1",
  provider_id: "pp_stripe_stripe",
  status: "pending",
  amount: 5,
  currency_code: "huf",
  context: { customer: { id: "cus_1", phone: PRIVATE, addresses: [{ address_1: PRIVATE }] }, account_holder: { data: { email: PRIVATE } } },
  data: { id: "pi_1", client_secret: "pi_1_secret", receipt_email: PRIVATE, customer: PRIVATE, metadata: { a: PRIVATE } },
  metadata: { a: PRIVATE },
  payment: { data: { a: PRIVATE } },
  field_of_tomorrow: PRIVATE,
}
const payment = { id: "pay_1", provider_id: "pp_stripe_stripe", amount: 5, created_at: "x", data: { a: PRIVATE }, payment_session: session, metadata: { a: PRIVATE } }
const collection = {
  id: "paycol_1",
  amount: 5,
  status: "not_paid",
  metadata: { a: PRIVATE },
  payment_sessions: [session],
  payments: [payment],
  payment_providers: [{ id: "pp_stripe_stripe", a: PRIVATE }],
}
const seen = {
  id: "paycol_1",
  amount: 5,
  status: "not_paid",
  payment_sessions: [
    { id: "ps_1", provider_id: "pp_stripe_stripe", status: "pending", amount: 5, currency_code: "huf", data: { id: "pi_1", client_secret: "pi_1_secret" } },
  ],
  payments: [{ id: "pay_1", provider_id: "pp_stripe_stripe", amount: 5, created_at: "x" }],
  payment_providers: [{ id: "pp_stripe_stripe" }],
}

const through = (middleware: typeof storePaymentCollection) => (body: unknown) => {
  let sent: unknown
  const res = { json: (value: unknown) => ((sent = value), res) } as never as { json: (body: unknown) => void }
  middleware({} as never, res as never, (() => undefined) as never)
  res.json(body)
  return sent
}
const CART = { id: "c", total: 5, payment_collection: collection }
const ORDER = { id: "o", total: 5, payment_collections: [collection] }

it.each([
  ["a cart", storeCartMetadata, { cart: CART }, { cart: { ...CART, payment_collection: seen } }],
  ["a line's deletion", storeCartMetadata, { id: "li", parent: CART }, { id: "li", parent: { ...CART, payment_collection: seen } }],
  ["the order a cart became", storeCartMetadata, { type: "order", order: ORDER }, { type: "order", order: { ...ORDER, payment_collections: [seen] } }],
  ["an order", storeOrderMetadata, { order: ORDER }, { order: { ...ORDER, payment_collections: [seen] } }],
  ["the order list", storeOrderMetadata, { orders: [ORDER, { id: "p" }], count: 2 }, { orders: [{ ...ORDER, payment_collections: [seen] }, { id: "p" }], count: 2 }],
  ["the customer's own orders", storeOrderMetadata, { customer: { id: "cus", orders: [ORDER] } }, { customer: { id: "cus", orders: [{ ...ORDER, payment_collections: [seen] }] } }],
  ["a payment collection", storePaymentCollection, { payment_collection: collection }, { payment_collection: seen }],
])("%s: the listed keys only", (_name, middleware, body, expected) => {
  const sent = through(middleware)(body)
  expect(sent).toEqual(expected)
  expect(JSON.stringify(sent)).not.toContain(PRIVATE)
})

it("what is not there stays not there, and an answer without a payment is as it was", () => {
  expect(withPublicPayments({ id: "c", payment_collection: null })).toEqual({ id: "c", payment_collection: null })
  expect(withPublicPayments({ payment_collection: { id: "p" } })).toEqual({ payment_collection: { id: "p" } })
  // the return from the bank asks for the data alone
  expect(withPublicPayments({ payment_collection: { payment_sessions: [{ data: { id: "pi_1" } }] } })).toEqual({ payment_collection: { payment_sessions: [{ data: { id: "pi_1" } }] } })
  expect(through(storePaymentCollection)({ message: "Nincs ilyen." })).toEqual({ message: "Nincs ilyen." })
  expect(through(storePaymentCollection)(null)).toBeNull()
})

it("stands on every route under /store/payment-collections: a prefix matcher with no method", () => {
  const route = middlewares.routes?.find((entry) => entry.matcher === "/store/payment-collections" && !(entry as { method?: unknown }).method)
  expect(route?.middlewares).toEqual([storePaymentCollection])
})
