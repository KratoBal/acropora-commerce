import { ACROPORA_LINE_ITEM_KIND_METADATA_KEY } from "./goods-total"

/**
 * BUYING A GIFT CARD IN THE SHOP (card fc2b3d19, slice S1; Balázs, 2026-12-12 17:33 and 17:36 UTC, the OS thread): the customer picks a
 * design, an amount, a text, a "from", the recipient's address and when it goes out, and pays BY CARD ONLY. The card itself is issued and
 * mailed at its time by slice S2; this file is the cart's part: the line, its rules, and how a cart that carries one is recognised.
 *
 * THE LINE is a custom one, as the cash-on-delivery fee is: no product, no variant, not shipped, not discountable, tax-inclusive (a consumer
 * price). What the customer chose rides in its metadata, and the order keeps it (Medusa copies the line).
 *
 * THE VAT IS NOT DECIDED HERE: the customer pays the face value either way, and how the sale and the redemption are invoiced is the OS's
 * (slice S5; acrobot 71178: an advance invoice at 27% at the sale, deducted from the redeeming order's final invoice).
 *
 * A GIFT-CARD CART IS ITS OWN CART: no goods beside it (and no gift card beside goods), and it is paid by card only, never by a gift card
 * or loyalty points (Balázs: "kizárólag bankkártyával").
 *
 * THE LINE IS RECOGNISED BY ITS METADATA MARKER ONLY, and that rests on `refuseClientCartMetadata` (middlewares.ts): no store route lets
 * a client write a line's metadata (the cart, the line-item routes). A goods line marked by the customer would pass as "not goods", and
 * the cart as a gift-card cart. If a new store route ever writes lines, it needs that guard too (barracuda, #979).
 */
export const GIFT_CARD_LINE_KIND = "gift_card" as const
/** Where the customer's choices ride on the line. */
export const GIFT_CARD_PURCHASE_METADATA_KEY = "acropora_gift_card_purchase" as const
export const GIFT_CARD_LINE_TITLE = "Ajándékkártya"

/** The fixed amounts the shop offers (Balázs's list); a free amount is allowed between the two settings. */
export const GIFT_CARD_DENOMINATIONS_HUF = [5_000, 10_000, 20_000, 50_000] as const
/** The text printed on the card, and the "from" field: their limits. */
export const GIFT_CARD_MESSAGE_MAX = 200
export const GIFT_CARD_FROM_MAX = 40
/** How far ahead a card can be scheduled. */
export const GIFT_CARD_SEND_AHEAD_MAX_DAYS = 365
/** A send time a little in the past is "now" (the form's clock and the server's differ); further back is a mistake. */
const SEND_AT_PAST_TOLERANCE_MS = 5 * 60 * 1000
const DESIGN_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** What the customer chose, as it rides on the line. `recipient_email` is null when the card goes to the buyer ("to_self"). */
export type GiftCardPurchase = {
  design_id: string
  amount: number
  message: string
  from_name: string
  recipient_email: string | null
  to_self: boolean
  /** ISO time it goes out; null: as soon as it is paid. */
  send_at: string | null
}

export type GiftCardPurchaseInput = {
  design_id?: unknown
  amount?: unknown
  message?: unknown
  from_name?: unknown
  recipient_email?: unknown
  to_self?: unknown
  send_at?: unknown
}

export type GiftCardAmountLimits = { minHuf: number; maxHuf: number }

/** The reasons a purchase is refused: a code for the storefront's sentence, and the Hungarian message for the logs. */
export type GiftCardPurchaseRefusal = { code: string; message: string }

type Line = {
  variant_id?: string | null
  metadata?: Record<string, unknown> | null
} | null | undefined

export const isGiftCardPurchaseLine = (item: Line): boolean =>
  item?.metadata?.[ACROPORA_LINE_ITEM_KIND_METADATA_KEY] === GIFT_CARD_LINE_KIND

/** A line that is neither a fee nor a gift card: something to be shipped or picked up. */
export const isGoodsLine = (item: Line): boolean => {
  const kind = item?.metadata?.[ACROPORA_LINE_ITEM_KIND_METADATA_KEY]
  return !!item && kind !== GIFT_CARD_LINE_KIND && kind !== "fee"
}

export const cartHasGiftCardPurchase = (items: readonly Line[] | null | undefined): boolean =>
  (items ?? []).some(isGiftCardPurchaseLine)

export const cartHasGoods = (items: readonly Line[] | null | undefined): boolean =>
  (items ?? []).some(isGoodsLine)

export const GIFT_CARD_PURCHASE_MIXED_MESSAGE =
  "Az ajándékkártyát külön kosárban lehet megvenni: termék mellé nem tehető, és ajándékkártya mellé sem tehető termék."
export const GIFT_CARD_PURCHASE_NO_CREDIT_MESSAGE =
  "Ajándékkártyát csak bankkártyával lehet venni: ajándékkártyával vagy hűségponttal nem fizethető."

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

/**
 * The customer's choices, checked. Every refusal names one field, so the form can say what to change. The design id is only checked
 * for its shape here: which designs exist is slice S3's (the admin-replaceable list).
 */
export const validateGiftCardPurchase = (
  input: GiftCardPurchaseInput,
  limits: GiftCardAmountLimits,
  now: Date = new Date(),
): { ok: true; purchase: GiftCardPurchase } | { ok: false; refusal: GiftCardPurchaseRefusal } => {
  const refuse = (code: string, message: string) => ({ ok: false as const, refusal: { code, message } })

  const design_id = text(input.design_id)
  if (!DESIGN_ID_PATTERN.test(design_id)) return refuse("gift_card_design_invalid", GIFT_CARD_DESIGN_MESSAGE)

  const amount = input.amount
  const fixed = (GIFT_CARD_DENOMINATIONS_HUF as readonly number[]).includes(amount as number)
  if (
    typeof amount !== "number" ||
    !Number.isInteger(amount) ||
    (!fixed && (amount < limits.minHuf || amount > limits.maxHuf))
  ) {
    return refuse(
      "gift_card_amount_invalid",
      `Az összeg ${limits.minHuf} és ${limits.maxHuf} forint közötti egész szám lehet, vagy egy a felkínált címletek közül.`,
    )
  }

  const message = text(input.message)
  if (Array.from(message).length > GIFT_CARD_MESSAGE_MAX)
    return refuse("gift_card_message_too_long", `A kártya szövege legfeljebb ${GIFT_CARD_MESSAGE_MAX} karakter lehet.`)
  const from_name = text(input.from_name)
  if (Array.from(from_name).length > GIFT_CARD_FROM_MAX)
    return refuse("gift_card_from_too_long", `A "Kitől" mező legfeljebb ${GIFT_CARD_FROM_MAX} karakter lehet.`)

  const to_self = input.to_self === true
  const email = text(input.recipient_email).toLowerCase()
  if (!to_self && !EMAIL_PATTERN.test(email))
    return refuse("gift_card_recipient_invalid", "Add meg a címzett e-mail-címét, vagy válaszd, hogy magadnak küldöd.")

  let send_at: string | null = null
  if (input.send_at !== undefined && input.send_at !== null && input.send_at !== "") {
    const when = typeof input.send_at === "string" ? new Date(input.send_at) : null
    const at = when?.getTime() ?? NaN
    if (
      !Number.isFinite(at) ||
      at < now.getTime() - SEND_AT_PAST_TOLERANCE_MS ||
      at > now.getTime() + GIFT_CARD_SEND_AHEAD_MAX_DAYS * 24 * 60 * 60 * 1000
    ) {
      return refuse(
        "gift_card_send_at_invalid",
        `A küldés időpontja most és ${GIFT_CARD_SEND_AHEAD_MAX_DAYS} nap múlva közötti lehet.`,
      )
    }
    send_at = when!.toISOString()
  }

  return {
    ok: true,
    purchase: { design_id, amount, message, from_name, recipient_email: to_self ? null : email, to_self, send_at },
  }
}

/**
 * GIFT CARDS ARE NOT ON SALE NOW (card 7d973b2c): the switch that lets their money be captured is off (`giftCardCaptureAllowed`). A card
 * sold then would be an order whose card is never made, so nothing takes it: not the cart, not the card payment, not the placement.
 */
export const GIFT_CARD_SALE_OFF: GiftCardPurchaseRefusal = {
  code: "gift_card_sale_off",
  message: "Ajándékkártya most nem vásárolható.",
}
/** The same where only the message travels (the payment start and the placement): the storefront finds the code in it, as `piece_held:`. */
export const GIFT_CARD_SALE_OFF_MESSAGE = `${GIFT_CARD_SALE_OFF.code}: ${GIFT_CARD_SALE_OFF.message}`

/**
 * THE DESIGN MUST BE ONE ON OFFER (slice S3): once the OS has written designs, a purchase takes only an active one's slug. Before
 * that (no active design at all) a shop with a Stripe TEST key takes any well-formed design (`trialDesigns`), as in S1: the
 * storefront shows its own trial cards. With a live key an empty list offers nothing (card 7d973b2c).
 */
export const designOffered = (designId: string, activeSlugs: readonly string[], trialDesigns: boolean): boolean =>
  activeSlugs.length === 0 ? trialDesigns : activeSlugs.includes(designId)

export const GIFT_CARD_DESIGN_MESSAGE = "Válassz egy kártyadizájnt."

export type GiftCardPurchaseLineData = {
  title: string
  quantity: 1
  unit_price: number
  is_custom_price: true
  is_tax_inclusive: true
  requires_shipping: false
  is_discountable: false
  metadata: Record<string, unknown>
}

/** The cart line of a checked purchase. */
export const buildGiftCardPurchaseLine = (purchase: GiftCardPurchase): GiftCardPurchaseLineData => ({
  title: GIFT_CARD_LINE_TITLE,
  quantity: 1,
  unit_price: purchase.amount,
  is_custom_price: true,
  is_tax_inclusive: true,
  requires_shipping: false,
  // no coupon takes anything off a gift card's face value (the same rule as the fee's, card 790da0cd)
  is_discountable: false,
  metadata: {
    [ACROPORA_LINE_ITEM_KIND_METADATA_KEY]: GIFT_CARD_LINE_KIND,
    [GIFT_CARD_PURCHASE_METADATA_KEY]: purchase,
  },
})

/**
 * WHAT A CART BEING ADDED TO MAY TAKE: no goods into a gift-card cart, and no gift card into a cart of goods. Fee lines do not count either
 * way. Null when the addition is fine.
 */
export const giftCardMixRefusal = (
  existing: readonly Line[] | null | undefined,
  adding: readonly Line[] | null | undefined,
): GiftCardPurchaseRefusal | null => {
  const addsGiftCard = cartHasGiftCardPurchase(adding)
  const addsGoods = cartHasGoods(adding)
  if ((addsGoods && (cartHasGiftCardPurchase(existing) || addsGiftCard)) || (addsGiftCard && cartHasGoods(existing))) {
    return { code: "gift_card_purchase_mixed_cart", message: GIFT_CARD_PURCHASE_MIXED_MESSAGE }
  }
  return null
}
