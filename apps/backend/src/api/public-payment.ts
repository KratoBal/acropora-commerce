import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * WHAT A STORE ANSWER SAYS OF A PAYMENT: closed lists, one place for every answer that can carry one (a cart, an order, the customer's own orders,
 * a payment collection). The rest of a session or a payment is between the server and the payment provider.
 *
 * ADDING A KEY HERE PUBLISHES IT. The storefront reads the provider, the status and the amounts, and of the provider's own data the two values the
 * card form and the return from the bank work with.
 */
const COLLECTION = [
  "id",
  "currency_code",
  "amount",
  "status",
  "authorized_amount",
  "captured_amount",
  "refunded_amount",
  "completed_at",
  "created_at",
  "updated_at",
]
const SESSION = ["id", "provider_id", "status", "amount", "currency_code"]
const PAYMENT = ["id", "provider_id", "amount", "currency_code", "created_at", "captured_at", "canceled_at"]
const DATA = ["id", "client_secret"]

type Fields = Record<string, unknown>
const isObject = (value: unknown): value is Fields => !!value && typeof value === "object" && !Array.isArray(value)

export const only = (value: object, keys: readonly string[]): Fields =>
  Object.fromEntries(Object.entries(value).filter(([key]) => keys.includes(key)))

/** Every object of a list; whatever is not a list or not an object says nothing. */
const each = (list: unknown, view: (one: Fields) => Fields): Fields[] => (Array.isArray(list) ? list.filter(isObject).map(view) : [])

const session = (one: Fields): Fields => ({ ...only(one, SESSION), ...(isObject(one.data) ? { data: only(one.data, DATA) } : {}) })

const collection = (one: Fields): Fields => ({
  ...only(one, COLLECTION),
  ...("payment_sessions" in one ? { payment_sessions: each(one.payment_sessions, session) } : {}),
  ...("payments" in one ? { payments: each(one.payments, (payment) => only(payment, PAYMENT)) } : {}),
  ...("payment_providers" in one ? { payment_providers: each(one.payment_providers, (provider) => only(provider, ["id"])) } : {}),
})

/** A cart or an order with its payments as above; everything else on it as it stands. */
export const withPublicPayments = (holder: Fields): Fields => ({
  ...holder,
  ...(isObject(holder.payment_collection) ? { payment_collection: collection(holder.payment_collection) } : {}),
  ...("payment_collections" in holder ? { payment_collections: each(holder.payment_collections, collection) } : {}),
})

/** Every answer under `/store/payment-collections`: the collection itself. */
export const storePaymentCollection = (_req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const send = res.json.bind(res)
  res.json = ((body: unknown) => send(isObject(body) ? withPublicPayments(body) : body)) as MedusaResponse["json"]
  next()
}
