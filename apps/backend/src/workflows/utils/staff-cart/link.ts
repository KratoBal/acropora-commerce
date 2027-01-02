import { MedusaError } from "@medusajs/framework/utils"

import { isUsablePhone } from "../delivery-phone"
import { LINK_DAYS } from "../order-payment/payment-link"
import { openStaffLink, sealStaffLink, staffLinkHash } from "./token"

/**
 * THE LINK TO A CART A COLLEAGUE PUT TOGETHER ON THE PHONE (telephone orders,
 * first slice; barracuda's points 1 to 3). The colleague builds a real cart
 * with the same workflows as the customer's, and the customer finishes it in
 * the normal checkout, on their own machine: the ÁSZF, the payment and every
 * gate of the checkout run there unchanged.
 *
 *   view   the lines and what they cost, at today's prices. No name, address,
 *          phone or e-mail: the mail may have gone to a mistyped address.
 *   open   the postcode or the phone number the colleague took; then, and only
 *          then, the cart id, which the storefront keeps in its cart cookie.
 *
 * The link lives as long as a payment link (`LINK_DAYS`), and ends sooner when
 * the order is placed, a new link is sent, or ten wrong answers were given.
 */
export const STAFF_CART_METADATA_KEY = "acropora_staff_cart"
export const STAFF_LINK_METADATA_KEY = "acropora_staff_link"

/** Wrong postcode or phone answers a link survives; the attempt limit alone would leave a postcode guessable over six days. */
export const STAFF_LINK_MAX_WRONG = 10

const DAY_MS = 24 * 60 * 60 * 1000

export type StaffLinkRecord = {
  /** SHA-256 of the token: the token itself is only in the customer's mail. */
  hash: string
  expires_at: string
  sent_at: string
  sent_by: string
  wrong: number
}

export type StaffCartLine = {
  id: string
  variant_id: string | null
  product_title: string | null
  variant_title: string | null
  title: string | null
  thumbnail: string | null
  quantity: number
  unit_price: number
  total: number
}

export type StaffCartAddress = {
  first_name?: string | null
  last_name?: string | null
  company?: string | null
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  postal_code?: string | null
  country_code?: string | null
  phone?: string | null
}

export type StaffCart = {
  id: string
  email: string | null
  customer_id: string | null
  completed_at: Date | string | null
  metadata: Record<string, unknown> | null
  items: StaffCartLine[]
  item_total: number
  total: number
  shipping_address: StaffCartAddress | null
  /** The cart is a picked customer's ACCOUNT: its mail goes to the account's own address. */
  account_bound: boolean
  /** The customer is at the payment step: a payment session stands on the cart. */
  has_payment_session: boolean
}

export type StaffLinkOperations = {
  load(cartId: string): Promise<StaffCart | null>
  /** One metadata key of the cart written; the module merges it, the other keys stay. */
  writeMetadata(cartId: string, key: string, value: unknown): Promise<void>
  /** One job at a time per cart's link. Nothing that takes the cart's own lock runs inside. */
  underLock<T>(cartId: string, job: () => Promise<T>): Promise<T>
  /** The cart re-priced at today's prices (`cart-price-guard.ts`). */
  refreshPrices(cartId: string): Promise<void>
  /** A hold for each unique piece among the variants, or a refusal in words (`cart-hold.ts`). */
  hold(cartId: string, variantIds: string[]): Promise<void>
}

export type StaffLinkState = "open" | "completed" | "superseded" | "expired" | "locked"

export const staffCartOf = (cart: StaffCart | null): StaffCart | null =>
  cart?.metadata?.[STAFF_CART_METADATA_KEY] ? cart : null

export const staffLinkOf = (metadata: Record<string, unknown> | null | undefined): StaffLinkRecord | null => {
  const record = metadata?.[STAFF_LINK_METADATA_KEY] as Partial<StaffLinkRecord> | undefined
  return record && typeof record.hash === "string" && typeof record.expires_at === "string"
    ? ({ ...record, wrong: Number(record.wrong) || 0 } as StaffLinkRecord)
    : null
}

const refuse = (message: string, code?: string): never => {
  throw new MedusaError(MedusaError.Types.CONFLICT, message, code)
}

export type StaffLinkAnswer = "postal_code" | "phone"

/** What can open the link: what the delivery address carries. */
export const contactAnswersOf = (address: StaffCartAddress | null): StaffLinkAnswer[] => [
  ...(address?.postal_code?.trim() ? (["postal_code"] as const) : []),
  ...(isUsablePhone(address?.phone) ? (["phone"] as const) : []),
]

/** The digits of a Hungarian number without its country or trunk prefix: "+36 30 ..." and "06 30 ..." are one number. */
const phoneKey = (value: string): string => {
  const digits = value.replace(/\D/g, "").replace(/^00/, "")
  return digits.replace(/^(36|06)(?=\d{8,9}$)/, "")
}

export type ContactAnswer = { postal_code?: string; phone?: string }

/** Whether the answer is the postcode or the phone number on the cart's delivery address. */
export const contactMatches = (address: StaffCartAddress | null, answer: ContactAnswer): boolean => {
  const postcode = address?.postal_code?.trim()
  if (answer.postal_code !== undefined) return !!postcode && answer.postal_code.trim() === postcode
  const phone = address?.phone
  if (!answer.phone || !isUsablePhone(answer.phone) || !isUsablePhone(phone)) return false
  return phoneKey(answer.phone) === phoneKey(phone as string)
}

export type PreparedStaffLink = { token: string; record: StaffLinkRecord }

/** What must stand before a link goes out; the sentences are the colleague's. */
export const assertLinkable = (cart: StaffCart): StaffCart => {
  if (cart.completed_at) refuse("Ebből a kosárból már rendelés lett, link nem küldhető.")
  if (!cart.items.length) refuse("A kosár üres, link nem küldhető.")
  if (!cart.email) refuse("A kosáron nincs e-mail cím, link nem küldhető.")
  if (!contactAnswersOf(cart.shipping_address).length) {
    refuse(
      "A link megnyitásához a vevő irányítószáma vagy telefonszáma kell: add meg a szállítási címen valamelyiket, mielőtt elküldöd."
    )
  }
  return cart
}

/**
 * The link the cart holds stops opening (the contact it was sent for is being corrected). Under the link's lock, so a wrong
 * answer counted at the same moment cannot write the old record back.
 */
export const revokeStaffLink = (cartId: string, ops: Pick<StaffLinkOperations, "load" | "writeMetadata" | "underLock">) =>
  ops.underLock(cartId, async () => {
    const record = staffLinkOf((await ops.load(cartId))?.metadata)
    if (record) await ops.writeMetadata(cartId, STAFF_LINK_METADATA_KEY, { ...record, hash: "" })
  })

export type ContactChange = { email?: string; shipping_address?: StaffCartAddress }

/**
 * A MISTYPED E-MAIL OR ADDRESS ON A CART THAT IS NOT AN ORDER YET (barracuda, #1412 review). The link goes first: a link
 * sent to the wrong address, or opening with the wrong postcode, must not open the corrected cart. A new one is sent by hand.
 */
export const changeStaffCartContact = async (
  cart: StaffCart,
  change: ContactChange,
  ops: Pick<StaffLinkOperations, "load" | "writeMetadata" | "underLock"> & {
    update(cartId: string, change: ContactChange): Promise<void>
  }
) => {
  if (change.email !== undefined && cart.account_bound && change.email !== cart.email?.trim().toLowerCase()) {
    refuse("A kosár egy vevő fiókjához kötött, a levél a fiók címére megy. Más címhez új kosarat kell összerakni.")
  }
  await revokeStaffLink(cart.id, ops)
  await ops.update(cart.id, change)
}

/** A new link: its record replaces the earlier one's, so the earlier link stops opening. */
export const newStaffLink = (cartId: string, sentBy: string, secret: string, now: Date): PreparedStaffLink => {
  const expiresAt = new Date(now.getTime() + LINK_DAYS * DAY_MS)
  const token = sealStaffLink({ cart_id: cartId, expires_at: expiresAt.getTime() }, secret)
  return {
    token,
    record: {
      hash: staffLinkHash(token),
      expires_at: expiresAt.toISOString(),
      sent_at: now.toISOString(),
      sent_by: sentBy,
      wrong: 0,
    },
  }
}

export const staffLinkState = (cart: StaffCart, token: string, now: Date): StaffLinkState => {
  if (cart.completed_at) return "completed"
  const record = staffLinkOf(cart.metadata)
  if (!record || record.hash !== staffLinkHash(token)) return "superseded"
  if (now.getTime() > Date.parse(record.expires_at)) return "expired"
  return record.wrong >= STAFF_LINK_MAX_WRONG ? "locked" : "open"
}

/** The codes the storefront picks its sentence by. */
export const STAFF_LINK_CODES = {
  notFound: "staff_link_not_found",
  completed: "staff_link_completed",
  superseded: "staff_link_superseded",
  expired: "staff_link_expired",
  locked: "staff_link_locked",
  contactMismatch: "staff_link_contact_mismatch",
} as const

const NOT_OPEN: Record<Exclude<StaffLinkState, "open">, string> = {
  completed: "Ezt a rendelést már leadtad, köszönjük!",
  superseded: "Ez a link már nem érvényes. Ha kaptál újabbat, azt használd.",
  expired: "Ez a link lejárt. Írj nekünk a webshop@acropora.hu címre, és segítünk.",
  locked: "Túl sok hibás próbálkozás volt, ezért ez a link lezárult. Írj nekünk a webshop@acropora.hu címre.",
}

const notFound = (): never => {
  throw new MedusaError(MedusaError.Types.NOT_FOUND, "A link nem található.", STAFF_LINK_CODES.notFound)
}

const resolveOpen = async (token: string, ops: StaffLinkOperations, secret: string, now: () => Date) => {
  const payload = openStaffLink(token, secret)
  if (!payload) return notFound()
  const cart = staffCartOf(await ops.load(payload.cart_id)) ?? notFound()
  const state = staffLinkState(cart, token, now())
  if (state !== "open") refuse(NOT_OPEN[state], STAFF_LINK_CODES[state])
  return cart
}

/** What the link shows before the contact check: lines and money, nothing about the person. */
export type StaffLinkView = {
  items: Pick<StaffCartLine, "product_title" | "variant_title" | "thumbnail" | "quantity" | "unit_price" | "total">[]
  item_total: number
  expires_at: string
  /** Which of the postcode and the phone number this cart can be opened with. */
  answers: StaffLinkAnswer[]
}

/**
 * Today's prices, unless a payment has started: a re-price would replace the session the customer is confirming, and the
 * checkout re-prices at the moment of placing anyway (`cart-price-guard.ts`).
 */
const refreshUnlessPaying = async (cart: StaffCart, ops: StaffLinkOperations) => {
  if (!cart.has_payment_session) await ops.refreshPrices(cart.id)
}

const viewOf = (cart: StaffCart): StaffLinkView => ({
  items: cart.items.map((line) => ({
    product_title: line.product_title ?? line.title,
    variant_title: line.variant_title,
    thumbnail: line.thumbnail,
    quantity: line.quantity,
    unit_price: line.unit_price,
    total: line.total,
  })),
  item_total: cart.item_total,
  expires_at: staffLinkOf(cart.metadata)!.expires_at,
  answers: contactAnswersOf(cart.shipping_address),
})

export const viewStaffLink = async (
  token: string,
  ops: StaffLinkOperations,
  secret: string,
  now: () => Date = () => new Date()
): Promise<StaffLinkView> => {
  const cart = await resolveOpen(token, ops, secret, now)
  await refreshUnlessPaying(cart, ops)
  return viewOf((await ops.load(cart.id))!)
}

export type OpenedStaffLink = StaffLinkView & {
  cart_id: string
  /** The sentence of a unique piece another cart holds now; null when every piece is kept for this one. */
  held: string | null
  /** The cart is an account's already: the storefront does not move it to whoever happens to be signed in. */
  account_bound: boolean
}

export const openStaffCartLink = async (
  token: string,
  answer: ContactAnswer,
  ops: StaffLinkOperations,
  secret: string,
  now: () => Date = () => new Date()
): Promise<OpenedStaffLink> => {
  const opening = await resolveOpen(token, ops, secret, now)
  const { id } = opening
  // counted under the lock, so answers sent at once cannot all be read against the same count
  await ops.underLock(id, async () => {
    const cart = await resolveOpen(token, ops, secret, now)
    if (contactMatches(cart.shipping_address, answer)) return
    const record = staffLinkOf(cart.metadata)!
    await ops.writeMetadata(id, STAFF_LINK_METADATA_KEY, { ...record, wrong: record.wrong + 1 })
    refuse("A megadott adat nem egyezik.", STAFF_LINK_CODES.contactMismatch)
  })

  await refreshUnlessPaying(opening, ops)
  const cart = (await ops.load(id))!
  let held: string | null = null
  try {
    await ops.hold(
      id,
      cart.items.flatMap((line) => (line.variant_id ? [line.variant_id] : []))
    )
  } catch (error) {
    if (!MedusaError.isMedusaError(error) || (error as MedusaError).type !== MedusaError.Types.NOT_ALLOWED) throw error
    held = (error as MedusaError).message
  }
  return { ...viewOf(cart), cart_id: id, held, account_bound: cart.account_bound }
}
