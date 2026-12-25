import { MedusaError } from "@medusajs/framework/utils"

export const CASH_ON_DELIVERY_FEE_SETTING_KEY =
  "cash_on_delivery_fee_huf" as const
export const SHIPPING_GLS_NORMAL_SETTING_KEY =
  "shipping_gls_normal_huf" as const
export const SHIPPING_GLS_HEAVY_SETTING_KEY = "shipping_gls_heavy_huf" as const
export const SHIPPING_FOXPOST_SETTING_KEY = "shipping_foxpost_huf" as const
/**
 * THE FREE-SHIPPING THRESHOLD IS PER CARRIER (Balázs, 2026-10-28 09:56 UTC,
 * message 1564940831658348567): Foxpost from 30 000 Ft, GLS from 50 000 Ft, as on
 * the old shop's Szállítás page. It used to be one `free_shipping_threshold_huf`
 * (default 50 000) for both. That key is gone from the code: a row stored under
 * it is ignored, and the migration `Migration20261028180000` deletes it
 * (LEGACY_COMMERCE_SETTING_KEYS below).
 */
export const FREE_SHIPPING_THRESHOLD_GLS_SETTING_KEY =
  "free_shipping_threshold_gls_huf" as const
export const FREE_SHIPPING_THRESHOLD_FOXPOST_SETTING_KEY =
  "free_shipping_threshold_foxpost_huf" as const

/**
 * A GIFT CARD'S FREE AMOUNT (card fc2b3d19): besides the fixed amounts (5, 10, 20 and 50 thousand, Balázs) the customer may type one
 * between these two. acrobot's proposal, Balázs did not dispute it; the defaults are a starting point, set in the Admin.
 */
export const GIFT_CARD_AMOUNT_MIN_SETTING_KEY = "gift_card_amount_min_huf" as const
export const GIFT_CARD_AMOUNT_MAX_SETTING_KEY = "gift_card_amount_max_huf" as const
export const DEFAULT_GIFT_CARD_AMOUNT_MIN_HUF = 3_000
export const DEFAULT_GIFT_CARD_AMOUNT_MAX_HUF = 200_000

/**
 * MPL THROUGH PACKLI (card 0588e52b; acrobot 71069): one price per MPL service and one free-shipping threshold. ALL FOUR ARE
 * PLACEHOLDERS until Balázs decides (the price to the customer per service, the threshold): no default here, on purpose, so nothing is
 * invented. They are set in the Admin like the GLS and Foxpost prices. Unlike those they are OPTIONAL for the shop as a whole
 * (`getShippingPricingSettings`): an unset MPL price stops only an MPL option's pricing, never GLS's or Foxpost's; an unset MPL
 * threshold means no free MPL shipping.
 */
export const SHIPPING_MPL_HOME_SETTING_KEY = "shipping_mpl_home_huf" as const
export const SHIPPING_MPL_POSTAPONT_SETTING_KEY =
  "shipping_mpl_postapont_huf" as const
export const SHIPPING_MPL_LOCKER_SETTING_KEY = "shipping_mpl_locker_huf" as const
export const FREE_SHIPPING_THRESHOLD_MPL_SETTING_KEY =
  "free_shipping_threshold_mpl_huf" as const

/**
 * THE MERCHANT FEED'S RESTOCK LEAD TIME, in days (card 69d18bff; acrobot 56624). Google requires an
 * `availability_date` for a `backorder` item, and today nothing in the OS holds a supplier lead time that
 * is read anywhere (`SupplierProduct.leadTimeDays` exists, unwritten). Unset (no default, on purpose): a
 * product at zero stock that may be backordered goes to the feed as `out_of_stock`. Set: as `backorder`,
 * available that many days from the day the feed is built. A business number, set, not coded.
 */
export const FEED_BACKORDER_LEAD_TIME_DAYS_SETTING_KEY =
  "feed_backorder_lead_time_days" as const

/**
 * THE LEAST PRICE HISTORY, IN DAYS, A REDUCTION NEEDS TO BE ANNOUNCED (card 90c54873; Balázs, 2026-11-24 10:06 UTC, "mehet a 15",
 * and "legyen állítható beállítás, alapérték 15"). The storefront shows a struck-out price and a "lowest price" line only for a
 * reduction whose reference price rests on at least this many days of history; a shorter history shows only the price to pay.
 * 15 is the floor the decree sets for a product on the market for less than 30 days (4/2009. (I. 30.) NFGM-SZMM rendelet 2/A. §
 * (5)); 30 is the general rule, so a larger number would hide a lawful reduction for no reason the decree gives. THE OS APPLIES IT:
 * it writes the Omnibus reference onto a variant only when the history reaches this far (the key being present is the OS's
 * statement that a reduction runs, and the storefront trusts it), so this module only holds and bounds the number.
 */
export const OMNIBUS_MIN_HISTORY_DAYS_SETTING_KEY =
  "omnibus_min_history_days" as const
export const OMNIBUS_MIN_HISTORY_DAYS_MIN = 15
export const OMNIBUS_MIN_HISTORY_DAYS_MAX = 30
export const DEFAULT_OMNIBUS_MIN_HISTORY_DAYS = 15

/**
 * THE LOYALTY REDEMPTION'S SETTINGS (card dfb79916; Balázs 2026-11-24 10:01 UTC: "minden szám és kapcsoló adminból állítható, a kép
 * értékei az alapértékek"): the master switch (0 or 1), what one point is worth, the order minimum, the least points at a time, and
 * the share of the total points may pay. Until now they came from the environment (`LOYALTY_*`); a stored row wins over the
 * environment, the environment over the default (`loyalty-credit.ts`, `resolveLoyaltySettings`). The defaults are the old shop's
 * (docs/husegpont-mai-szabalyok-unas.md): 1 point = 1 Ft, orders from 30 000 Ft, 100 points at least, up to 100 percent, OFF.
 */
export const LOYALTY_REDEMPTION_ENABLED_SETTING_KEY = "loyalty_redemption_enabled" as const
export const LOYALTY_POINT_VALUE_HUF_SETTING_KEY = "loyalty_point_value_huf" as const
export const LOYALTY_MIN_ORDER_HUF_SETTING_KEY = "loyalty_min_order_huf" as const
export const LOYALTY_MIN_POINTS_SETTING_KEY = "loyalty_min_points" as const
export const LOYALTY_MAX_PERCENT_SETTING_KEY = "loyalty_max_percent" as const

/**
 * THE LOYALTY ACCRUAL'S SETTINGS (card dfb79916; Balázs 2026-11-24: every number and switch settable, the old shop's values the
 * defaults; the old shop's rule: 3 percent of the gross price, nothing on a product that was on sale, credited when the order is
 * closed). The switch is OFF until the owner turns it on, as the redemption's is (the picture of the old shop does not say
 * whether the new shop starts crediting on day one). `loyalty_accrual_percent` is a whole percent of the gross amount of the
 * lines the order paid for (a point is worth `loyalty_point_value_huf`); `loyalty_accrual_on_sale_items` 0 keeps a line that was
 * bought at a sale price out of the base (the line carries `compare_at_unit_price` since Medusa made it, so the sale is the
 * one the customer BOUGHT, not the one running at closing time).
 */
export const LOYALTY_ACCRUAL_ENABLED_SETTING_KEY = "loyalty_accrual_enabled" as const
export const LOYALTY_ACCRUAL_PERCENT_SETTING_KEY = "loyalty_accrual_percent" as const
export const LOYALTY_ACCRUAL_ON_SALE_ITEMS_SETTING_KEY = "loyalty_accrual_on_sale_items" as const

/**
 * THE SIGN-UP AND NEWSLETTER BONUSES (card dfb79916; the old shop's picture, emlék 2935: 500 points after registering, 500 after
 * confirming the newsletter; Balázs 2026-11-24, emlék 2936: every number settable, the picture's values the defaults). Whole points,
 * 0 means "no bonus". They sit UNDER the accrual's master switch (`loyalty_accrual_enabled`): while that is off, nothing is credited.
 * Once per customer (the ledger key), the newsletter one only after the double opt-in confirmation.
 */
export const LOYALTY_SIGNUP_BONUS_POINTS_SETTING_KEY = "loyalty_signup_bonus_points" as const
export const LOYALTY_NEWSLETTER_BONUS_POINTS_SETTING_KEY = "loyalty_newsletter_bonus_points" as const

/**
 * THE CUSTOMER MAIL SWITCHES, ONE PER EVENT (card cdb171a9; Balázs 2026-12-17, the UNAS "Értesítések" table: "a webshop beállításaiban megjelennek hogy szerkeszteni tudjam?"). 1 on, 0 off. NO DEFAULT ON PURPOSE: with no row
 * the event keeps what it did before (the mails that have their own environment switch follow it, the others go), so deploying this changes nothing; a row is the owner's explicit choice and wins
 * over the environment. The events and the templates each covers: \`workflows/utils/webshop-mail/events.ts\`.
 */
export const MAIL_EVENT_ORDER_PLACED_SETTING_KEY = "mail_event_order_placed" as const
export const MAIL_EVENT_ORDER_STATUS_SETTING_KEY = "mail_event_order_status" as const
export const MAIL_EVENT_PAYMENT_REFUNDED_SETTING_KEY = "mail_event_payment_refunded" as const
export const MAIL_EVENT_PASSWORD_RESET_SETTING_KEY = "mail_event_password_reset" as const
export const MAIL_EVENT_PAYMENT_SUCCEEDED_SETTING_KEY = "mail_event_payment_succeeded" as const
export const MAIL_EVENT_CUSTOMER_REGISTERED_SETTING_KEY = "mail_event_customer_registered" as const
export const MAIL_EVENT_CUSTOMER_UPDATED_SETTING_KEY = "mail_event_customer_updated" as const
export const MAIL_EVENT_PASSWORD_CHANGED_SETTING_KEY = "mail_event_password_changed" as const
export const MAIL_EVENT_NEWSLETTER_UNSUBSCRIBED_SETTING_KEY = "mail_event_newsletter_unsubscribed" as const
export const MAIL_EVENT_CUSTOMER_DELETED_SETTING_KEY = "mail_event_customer_deleted" as const
export const MAIL_EVENT_PAYMENT_FAILED_SETTING_KEY = "mail_event_payment_failed" as const
// three more mail families with their own switch (barracuda's E7 proposal, 2026-12-18; acrobot 76538)
export const MAIL_EVENT_PAYMENT_LINK_SETTING_KEY = "mail_event_payment_link" as const
export const MAIL_EVENT_STOCK_ALERT_SETTING_KEY = "mail_event_stock_alert" as const
export const MAIL_EVENT_GOOGLE_LINKED_SETTING_KEY = "mail_event_google_linked" as const
export const MAIL_EVENT_NEWSLETTER_SUBSCRIBE_SETTING_KEY = "mail_event_newsletter_subscribe" as const
export const MAIL_EVENT_FORM_RECEIVED_SETTING_KEY = "mail_event_form_received" as const
// the "Készletezés" status mail on its own switch (Balázs 2026-12-22 #18: off at launch, the other status mails on; acrobot 77892)
export const MAIL_EVENT_ORDER_STOCKING_SETTING_KEY = "mail_event_order_stocking" as const
export const MAIL_EVENT_GIFT_CARD_SURPLUS_SETTING_KEY = "mail_event_gift_card_surplus" as const

/**
 * SUTYERÁK, THE SHOP'S CHAT (card 99a83bee; Balázs 2026-12-24, acrobot 80739). OFF until the owner turns it on. The numbers are what holds the AI's cost: a guest
 * may ask `guest_questions` in `guest_days`, one network address `address_daily` a day (whoever deletes the cookie), all guests together `guests_daily` (a robot from
 * many addresses; 0 stops the guests and leaves the signed-in customers), a signed-in customer `customer_daily`, all signed-in customers together `customers_daily`
 * (anybody can register many accounts; a count of its own, so they never use up the guests' day). `workflows/utils/sutyerak/limits.ts` counts them.
 */
export const SUTYERAK_ENABLED_SETTING_KEY = "sutyerak_enabled" as const
export const SUTYERAK_GUEST_QUESTIONS_SETTING_KEY = "sutyerak_guest_questions" as const
export const SUTYERAK_GUEST_DAYS_SETTING_KEY = "sutyerak_guest_days" as const
export const SUTYERAK_ADDRESS_DAILY_SETTING_KEY = "sutyerak_address_daily" as const
export const SUTYERAK_GUESTS_DAILY_SETTING_KEY = "sutyerak_guests_daily" as const
export const SUTYERAK_CUSTOMER_DAILY_SETTING_KEY = "sutyerak_customer_daily" as const
export const SUTYERAK_CUSTOMERS_DAILY_SETTING_KEY = "sutyerak_customers_daily" as const

/**
 * KEYS THAT NO LONGER EXIST IN THE CODE. A row under one of them is ignored by
 * the accessor and cannot be removed from the Admin (the settings list shows it
 * as unknown), so a data migration deletes it. EACH KEY NEEDS ITS OWN MIGRATION
 * (with its own literal key): a migration that has run never runs again, so
 * adding a key to this list does not delete anything by itself. NEVER put a
 * live key here (a unit test keeps this list apart from the live keys).
 */
export const LEGACY_COMMERCE_SETTING_KEYS = [
  "free_shipping_threshold_huf",
] as const

export const COMMERCE_SETTING_KEYS = [
  CASH_ON_DELIVERY_FEE_SETTING_KEY,
  SHIPPING_GLS_NORMAL_SETTING_KEY,
  SHIPPING_GLS_HEAVY_SETTING_KEY,
  SHIPPING_FOXPOST_SETTING_KEY,
  FREE_SHIPPING_THRESHOLD_GLS_SETTING_KEY,
  FREE_SHIPPING_THRESHOLD_FOXPOST_SETTING_KEY,
  GIFT_CARD_AMOUNT_MIN_SETTING_KEY,
  GIFT_CARD_AMOUNT_MAX_SETTING_KEY,
  SHIPPING_MPL_HOME_SETTING_KEY,
  SHIPPING_MPL_POSTAPONT_SETTING_KEY,
  SHIPPING_MPL_LOCKER_SETTING_KEY,
  FREE_SHIPPING_THRESHOLD_MPL_SETTING_KEY,
  FEED_BACKORDER_LEAD_TIME_DAYS_SETTING_KEY,
  OMNIBUS_MIN_HISTORY_DAYS_SETTING_KEY,
  LOYALTY_REDEMPTION_ENABLED_SETTING_KEY,
  LOYALTY_POINT_VALUE_HUF_SETTING_KEY,
  LOYALTY_MIN_ORDER_HUF_SETTING_KEY,
  LOYALTY_MIN_POINTS_SETTING_KEY,
  LOYALTY_MAX_PERCENT_SETTING_KEY,
  LOYALTY_ACCRUAL_ENABLED_SETTING_KEY,
  LOYALTY_ACCRUAL_PERCENT_SETTING_KEY,
  LOYALTY_ACCRUAL_ON_SALE_ITEMS_SETTING_KEY,
  LOYALTY_SIGNUP_BONUS_POINTS_SETTING_KEY,
  LOYALTY_NEWSLETTER_BONUS_POINTS_SETTING_KEY,
  MAIL_EVENT_ORDER_PLACED_SETTING_KEY,
  MAIL_EVENT_ORDER_STATUS_SETTING_KEY,
  MAIL_EVENT_PAYMENT_REFUNDED_SETTING_KEY,
  MAIL_EVENT_PAYMENT_SUCCEEDED_SETTING_KEY,
  MAIL_EVENT_CUSTOMER_REGISTERED_SETTING_KEY,
  MAIL_EVENT_CUSTOMER_UPDATED_SETTING_KEY,
  MAIL_EVENT_PASSWORD_CHANGED_SETTING_KEY,
  MAIL_EVENT_NEWSLETTER_UNSUBSCRIBED_SETTING_KEY,
  MAIL_EVENT_CUSTOMER_DELETED_SETTING_KEY,
  MAIL_EVENT_PAYMENT_FAILED_SETTING_KEY,
  MAIL_EVENT_PAYMENT_LINK_SETTING_KEY,
  MAIL_EVENT_STOCK_ALERT_SETTING_KEY,
  MAIL_EVENT_GOOGLE_LINKED_SETTING_KEY,
  MAIL_EVENT_PASSWORD_RESET_SETTING_KEY,
  MAIL_EVENT_NEWSLETTER_SUBSCRIBE_SETTING_KEY,
  MAIL_EVENT_FORM_RECEIVED_SETTING_KEY,
  MAIL_EVENT_ORDER_STOCKING_SETTING_KEY,
  MAIL_EVENT_GIFT_CARD_SURPLUS_SETTING_KEY,
  SUTYERAK_ENABLED_SETTING_KEY,
  SUTYERAK_GUEST_QUESTIONS_SETTING_KEY,
  SUTYERAK_GUEST_DAYS_SETTING_KEY,
  SUTYERAK_ADDRESS_DAILY_SETTING_KEY,
  SUTYERAK_GUESTS_DAILY_SETTING_KEY,
  SUTYERAK_CUSTOMER_DAILY_SETTING_KEY,
  SUTYERAK_CUSTOMERS_DAILY_SETTING_KEY,
] as const

export type CommerceSettingKey = (typeof COMMERCE_SETTING_KEYS)[number]

export const DEFAULT_CASH_ON_DELIVERY_FEE_HUF = 450
export const DEFAULT_FREE_SHIPPING_THRESHOLD_GLS_HUF = 50_000
export const DEFAULT_FREE_SHIPPING_THRESHOLD_FOXPOST_HUF = 30_000

export type CommerceSettingDefinition = Readonly<{
  key: CommerceSettingKey
  description: string
  normalize: (raw: unknown) => number
  /** Omitted when the business has not approved a fallback value. */
  defaultValue?: number
}>

/**
 * Normalizes an operational HUF value at the boundary of the settings domain.
 * HUF has no minor unit, and a negative operational price is never valid.
 */
export const normalizeNonNegativeWholeHuf = (
  raw: unknown,
  key: string
): number => {
  const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${key} must be a number, received ${JSON.stringify(raw)}`
    )
  }

  if (!Number.isInteger(value)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${key} must be a whole number of forints, received ${value}`
    )
  }

  if (value < 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${key} must not be negative, received ${value}`
    )
  }

  return value
}

const hufDefinition = (
  key: CommerceSettingKey,
  description: string,
  defaultValue?: number
): CommerceSettingDefinition => ({
  key,
  description,
  normalize: (raw) => normalizeNonNegativeWholeHuf(raw, key),
  ...(defaultValue === undefined ? {} : { defaultValue }),
})

export const FEED_BACKORDER_LEAD_TIME_DAYS_MAX = 365

/** A lead time: whole days, 1 to 365 (0 would promise delivery today; more than a year is a typo). */
export const normalizeLeadTimeDays = (raw: unknown, key: string): number => {
  const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > FEED_BACKORDER_LEAD_TIME_DAYS_MAX
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${key} must be a whole number of days from 1 to ${FEED_BACKORDER_LEAD_TIME_DAYS_MAX}, received ${JSON.stringify(raw)}`
    )
  return value
}

/** The Omnibus history threshold: whole days from 15 (the decree's floor) to 30 (the general rule). */
export const normalizeOmnibusMinHistoryDays = (
  raw: unknown,
  key: string
): number => {
  const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < OMNIBUS_MIN_HISTORY_DAYS_MIN ||
    value > OMNIBUS_MIN_HISTORY_DAYS_MAX
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${key} must be a whole number of days from ${OMNIBUS_MIN_HISTORY_DAYS_MIN} to ${OMNIBUS_MIN_HISTORY_DAYS_MAX}, received ${JSON.stringify(raw)}`
    )
  return value
}

/** A whole number within `min`..`max`; numeric text is accepted (a stored row is text). */
export const normalizeWholeInRange = (
  raw: unknown,
  key: string,
  min: number,
  max: number
): number => {
  const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${key} must be a whole number from ${min} to ${max}, received ${JSON.stringify(raw)}`
    )
  return value
}

/** A switch is 0 (off) or 1 (on); the texts true and false are accepted at the edge too and stored as 1 and 0. */
export const normalizeSwitch = (raw: unknown, key: string): number => {
  if (raw === true || raw === "true") return 1
  if (raw === false || raw === "false") return 0
  return normalizeWholeInRange(raw, key, 0, 1)
}

/** The longest a guest's questions may count: the storefront's guest cookie lives exactly this long, so a longer count would lose its guest. */
export const SUTYERAK_GUEST_DAYS_MAX = 90

const wholeDefinition = (
  key: CommerceSettingKey,
  description: string,
  min: number,
  max: number,
  defaultValue: number
): CommerceSettingDefinition => ({
  key,
  description,
  normalize: (raw) => normalizeWholeInRange(raw, key, min, max),
  defaultValue,
})

/** Single source of truth for keys, descriptions, validation and defaults. */
export const COMMERCE_SETTING_DEFINITIONS: Record<
  CommerceSettingKey,
  CommerceSettingDefinition
> = {
  [CASH_ON_DELIVERY_FEE_SETTING_KEY]: hufDefinition(
    CASH_ON_DELIVERY_FEE_SETTING_KEY,
    "Utánvét kezelési díj, forintban. Csak utánvétes fizetésnél számítjuk fel, rendelésenként egyszer.",
    DEFAULT_CASH_ON_DELIVERY_FEE_HUF
  ),
  [SHIPPING_GLS_NORMAL_SETTING_KEY]: hufDefinition(
    SHIPPING_GLS_NORMAL_SETTING_KEY,
    "Normál GLS szállítási díj, forintban."
  ),
  [SHIPPING_GLS_HEAVY_SETTING_KEY]: hufDefinition(
    SHIPPING_GLS_HEAVY_SETTING_KEY,
    "GLS nehézáru szállítási díj, forintban."
  ),
  [SHIPPING_FOXPOST_SETTING_KEY]: hufDefinition(
    SHIPPING_FOXPOST_SETTING_KEY,
    "Foxpost csomagponti szállítási díj, forintban."
  ),
  [FREE_SHIPPING_THRESHOLD_GLS_SETTING_KEY]: hufDefinition(
    FREE_SHIPPING_THRESHOLD_GLS_SETTING_KEY,
    "Az ingyenes normál GLS szállítás áruérték-küszöbe, forintban. A nehézáru nem ingyenes.",
    DEFAULT_FREE_SHIPPING_THRESHOLD_GLS_HUF
  ),
  [FREE_SHIPPING_THRESHOLD_FOXPOST_SETTING_KEY]: hufDefinition(
    FREE_SHIPPING_THRESHOLD_FOXPOST_SETTING_KEY,
    "Az ingyenes Foxpost szállítás áruérték-küszöbe, forintban.",
    DEFAULT_FREE_SHIPPING_THRESHOLD_FOXPOST_HUF
  ),
  [GIFT_CARD_AMOUNT_MIN_SETTING_KEY]: hufDefinition(
    GIFT_CARD_AMOUNT_MIN_SETTING_KEY,
    "Az ajándékkártya szabadon választható összegének alsó határa, forintban (a fix címletek mellett).",
    DEFAULT_GIFT_CARD_AMOUNT_MIN_HUF
  ),
  [GIFT_CARD_AMOUNT_MAX_SETTING_KEY]: hufDefinition(
    GIFT_CARD_AMOUNT_MAX_SETTING_KEY,
    "Az ajándékkártya szabadon választható összegének felső határa, forintban.",
    DEFAULT_GIFT_CARD_AMOUNT_MAX_HUF
  ),
  [SHIPPING_MPL_HOME_SETTING_KEY]: hufDefinition(
    SHIPPING_MPL_HOME_SETTING_KEY,
    "HELYŐRZŐ, Balázs döntéséig: MPL házhozszállítás díja, forintban. Üresen az MPL házhozszállítás nem árazható."
  ),
  [SHIPPING_MPL_POSTAPONT_SETTING_KEY]: hufDefinition(
    SHIPPING_MPL_POSTAPONT_SETTING_KEY,
    "HELYŐRZŐ, Balázs döntéséig: MPL Postapont díja, forintban. Üresen az MPL Postapont nem árazható."
  ),
  [SHIPPING_MPL_LOCKER_SETTING_KEY]: hufDefinition(
    SHIPPING_MPL_LOCKER_SETTING_KEY,
    "HELYŐRZŐ, Balázs döntéséig: MPL csomagautomata díja, forintban. Üresen az MPL csomagautomata nem árazható."
  ),
  [FREE_SHIPPING_THRESHOLD_MPL_SETTING_KEY]: hufDefinition(
    FREE_SHIPPING_THRESHOLD_MPL_SETTING_KEY,
    "HELYŐRZŐ, Balázs döntéséig: az ingyenes MPL-szállítás áruérték-küszöbe, forintban. Üresen az MPL-szállítás nem ingyenes."
  ),
  [FEED_BACKORDER_LEAD_TIME_DAYS_SETTING_KEY]: {
    key: FEED_BACKORDER_LEAD_TIME_DAYS_SETTING_KEY,
    description:
      "Utánrendelhető, nulla készletű termék beszerzési átfutása napokban a termék-feedhez (Google, Meta). Üresen a feed az ilyen terméket nincs készleten-ként adja.",
    normalize: (raw) =>
      normalizeLeadTimeDays(raw, FEED_BACKORDER_LEAD_TIME_DAYS_SETTING_KEY),
  },
  [OMNIBUS_MIN_HISTORY_DAYS_SETTING_KEY]: {
    key: OMNIBUS_MIN_HISTORY_DAYS_SETTING_KEY,
    description:
      "Hány napos ár-előzmény kell ahhoz, hogy egy árcsökkentést közöljünk (áthúzott ár és legalacsonyabb ár sor). 15 és 30 nap között; a 15 a rendelet alsó határa a 30 napnál rövidebb ideje forgalmazott termékre.",
    normalize: (raw) =>
      normalizeOmnibusMinHistoryDays(raw, OMNIBUS_MIN_HISTORY_DAYS_SETTING_KEY),
    defaultValue: DEFAULT_OMNIBUS_MIN_HISTORY_DAYS,
  },
  [LOYALTY_REDEMPTION_ENABLED_SETTING_KEY]: {
    key: LOYALTY_REDEMPTION_ENABLED_SETTING_KEY,
    description:
      "A hűségpont beváltása a pénztárban: 1 bekapcsolva, 0 kikapcsolva. Alapból ki van kapcsolva.",
    normalize: (raw) => normalizeSwitch(raw, LOYALTY_REDEMPTION_ENABLED_SETTING_KEY),
    defaultValue: 0,
  },
  [LOYALTY_POINT_VALUE_HUF_SETTING_KEY]: {
    key: LOYALTY_POINT_VALUE_HUF_SETTING_KEY,
    description: "Egy hűségpont értéke forintban (a mai bolt: 1 pont = 1 Ft).",
    normalize: (raw) =>
      normalizeWholeInRange(raw, LOYALTY_POINT_VALUE_HUF_SETTING_KEY, 1, 1_000_000),
    defaultValue: 1,
  },
  [LOYALTY_MIN_ORDER_HUF_SETTING_KEY]: {
    key: LOYALTY_MIN_ORDER_HUF_SETTING_KEY,
    description:
      "A rendelés legalább ennyi forint (a hitelek előtti végösszeg, szállítással), hogy a pont beváltható legyen. 0: nincs alsó határ.",
    normalize: (raw) =>
      normalizeWholeInRange(raw, LOYALTY_MIN_ORDER_HUF_SETTING_KEY, 0, 1_000_000_000),
    defaultValue: 30_000,
  },
  [LOYALTY_MIN_POINTS_SETTING_KEY]: {
    key: LOYALTY_MIN_POINTS_SETTING_KEY,
    description: "Legalább ennyi pontot lehet egyszerre beváltani.",
    normalize: (raw) =>
      normalizeWholeInRange(raw, LOYALTY_MIN_POINTS_SETTING_KEY, 1, 1_000_000_000),
    defaultValue: 100,
  },
  [LOYALTY_MAX_PERCENT_SETTING_KEY]: {
    key: LOYALTY_MAX_PERCENT_SETTING_KEY,
    description: "A végösszeg hány százalékát fizetheti a vevő pontokból (1 és 100 között).",
    normalize: (raw) =>
      normalizeWholeInRange(raw, LOYALTY_MAX_PERCENT_SETTING_KEY, 1, 100),
    defaultValue: 100,
  },
  [LOYALTY_ACCRUAL_ENABLED_SETTING_KEY]: {
    key: LOYALTY_ACCRUAL_ENABLED_SETTING_KEY,
    description:
      "A hűségpont gyűjtése: 1 bekapcsolva, 0 kikapcsolva. Alapból ki van kapcsolva.",
    normalize: (raw) => normalizeSwitch(raw, LOYALTY_ACCRUAL_ENABLED_SETTING_KEY),
    defaultValue: 0,
  },
  [LOYALTY_ACCRUAL_PERCENT_SETTING_KEY]: {
    key: LOYALTY_ACCRUAL_PERCENT_SETTING_KEY,
    description:
      "A rendelés bruttó tételeinek hány százaléka jár pontban (a mai bolt: 3). Egész százalék, 0 és 100 között.",
    normalize: (raw) => normalizeWholeInRange(raw, LOYALTY_ACCRUAL_PERCENT_SETTING_KEY, 0, 100),
    defaultValue: 3,
  },
  [LOYALTY_ACCRUAL_ON_SALE_ITEMS_SETTING_KEY]: {
    key: LOYALTY_ACCRUAL_ON_SALE_ITEMS_SETTING_KEY,
    description:
      "Jár-e pont az akciós áron vett tételre: 1 igen, 0 nem (a mai bolt: nem).",
    normalize: (raw) => normalizeSwitch(raw, LOYALTY_ACCRUAL_ON_SALE_ITEMS_SETTING_KEY),
    defaultValue: 0,
  },
  [LOYALTY_SIGNUP_BONUS_POINTS_SETTING_KEY]: {
    key: LOYALTY_SIGNUP_BONUS_POINTS_SETTING_KEY,
    description:
      "Hány pontot kap a vevő a regisztrációért, egyszer (a mai bolt: 500). 0: nem jár. Csak bekapcsolt pontgyűjtésnél ír jóvá.",
    normalize: (raw) => normalizeWholeInRange(raw, LOYALTY_SIGNUP_BONUS_POINTS_SETTING_KEY, 0, 1_000_000),
    defaultValue: 500,
  },
  [LOYALTY_NEWSLETTER_BONUS_POINTS_SETTING_KEY]: {
    key: LOYALTY_NEWSLETTER_BONUS_POINTS_SETTING_KEY,
    description:
      "Hány pontot kap a vevő a hírlevél-feliratkozás megerősítéséért, egyszer (a mai bolt: 500). 0: nem jár. Csak a megerősítés után, bekapcsolt pontgyűjtésnél.",
    normalize: (raw) => normalizeWholeInRange(raw, LOYALTY_NEWSLETTER_BONUS_POINTS_SETTING_KEY, 0, 1_000_000),
    defaultValue: 500,
  },
  [MAIL_EVENT_ORDER_PLACED_SETTING_KEY]: {
    key: MAIL_EVENT_ORDER_PLACED_SETTING_KEY,
    description: "A megrendelés visszaigazoló levele a vevőnek: 1 megy, 0 nem megy. Nincs érték: a levél a korábbi módon megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_ORDER_PLACED_SETTING_KEY),
  },
  [MAIL_EVENT_ORDER_STATUS_SETTING_KEY]: {
    key: MAIL_EVENT_ORDER_STATUS_SETTING_KEY,
    description: "A rendelés állapotváltozásainak levelei a vevőnek (visszaigazolva, úton, átvehető, lezárva, feladtuk, két részben, csúszik): 1 megy, 0 nem megy. Nincs érték: a levelek a korábbi módon mennek.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_ORDER_STATUS_SETTING_KEY),
  },
  [MAIL_EVENT_PAYMENT_REFUNDED_SETTING_KEY]: {
    key: MAIL_EVENT_PAYMENT_REFUNDED_SETTING_KEY,
    description: "A visszatérítés levele a vevőnek: 1 megy, 0 nem megy. Nincs érték: a levél a korábbi módon megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_PAYMENT_REFUNDED_SETTING_KEY),
  },
  [MAIL_EVENT_PAYMENT_SUCCEEDED_SETTING_KEY]: {
    key: MAIL_EVENT_PAYMENT_SUCCEEDED_SETTING_KEY,
    description: "A sikeres fizetés levele a vevőnek (kártyánál a terhelés, átutalásnál a beérkezés): 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_PAYMENT_SUCCEEDED_SETTING_KEY),
  },
  [MAIL_EVENT_CUSTOMER_REGISTERED_SETTING_KEY]: {
    key: MAIL_EVENT_CUSTOMER_REGISTERED_SETTING_KEY,
    description: "A regisztráció levele a vevőnek: 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_CUSTOMER_REGISTERED_SETTING_KEY),
  },
  [MAIL_EVENT_CUSTOMER_UPDATED_SETTING_KEY]: {
    key: MAIL_EVENT_CUSTOMER_UPDATED_SETTING_KEY,
    description: "Az adatmódosítás levele a vevőnek: 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_CUSTOMER_UPDATED_SETTING_KEY),
  },
  [MAIL_EVENT_PASSWORD_CHANGED_SETTING_KEY]: {
    key: MAIL_EVENT_PASSWORD_CHANGED_SETTING_KEY,
    description: "Az új jelszó beállításának értesítője a vevőnek: 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_PASSWORD_CHANGED_SETTING_KEY),
  },
  [MAIL_EVENT_NEWSLETTER_UNSUBSCRIBED_SETTING_KEY]: {
    key: MAIL_EVENT_NEWSLETTER_UNSUBSCRIBED_SETTING_KEY,
    description: "A hírlevélről való leiratkozás visszaigazolása: 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_NEWSLETTER_UNSUBSCRIBED_SETTING_KEY),
  },
  [MAIL_EVENT_CUSTOMER_DELETED_SETTING_KEY]: {
    key: MAIL_EVENT_CUSTOMER_DELETED_SETTING_KEY,
    description: "A vevő saját fióktörlésének visszaigazolása: 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_CUSTOMER_DELETED_SETTING_KEY),
  },
  [MAIL_EVENT_PAYMENT_FAILED_SETTING_KEY]: {
    key: MAIL_EVENT_PAYMENT_FAILED_SETTING_KEY,
    description: "A sikertelen kártyás fizetés levele a vevőnek (az újrapróbálás linkjével): 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_PAYMENT_FAILED_SETTING_KEY),
  },
  [MAIL_EVENT_PAYMENT_LINK_SETTING_KEY]: {
    key: MAIL_EVENT_PAYMENT_LINK_SETTING_KEY,
    description: "A kezelő által küldött fizetési link és a fizetési emlékeztető: 1 megy, 0 nem megy. Nincs érték: a levél megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_PAYMENT_LINK_SETTING_KEY),
  },
  [MAIL_EVENT_STOCK_ALERT_SETTING_KEY]: {
    key: MAIL_EVENT_STOCK_ALERT_SETTING_KEY,
    description:
      "A készletfigyelő levelei (a feliratkozás megerősítése és az értesítés, hogy a termék újra kapható): 1 megy, 0 nem megy. Nincs érték: a levél megy. A funkciót magát az ACROPORA_STOCK_ALERT kapcsolja. FIGYELEM: 0-ra állítva a megerősítő levél sem megy, és megerősítés nélkül nincs feliratkozás, tehát a készletfigyelő gyakorlatilag leáll.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_STOCK_ALERT_SETTING_KEY),
  },
  [MAIL_EVENT_GOOGLE_LINKED_SETTING_KEY]: {
    key: MAIL_EVENT_GOOGLE_LINKED_SETTING_KEY,
    description:
      "Az értesítő, hogy a vevő fiókját Google-fiókkal kötöttük össze: 1 megy, 0 nem megy. Nincs érték: a levél megy. A megerősítő levél (az összekötés linkje) nem kapcsolható, mert a folyamat része.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_GOOGLE_LINKED_SETTING_KEY),
  },
  [MAIL_EVENT_PASSWORD_RESET_SETTING_KEY]: {
    key: MAIL_EVENT_PASSWORD_RESET_SETTING_KEY,
    description: "Az új jelszó beállításának levele: 1 megy, 0 nem megy. Nincs érték: a környezeti kapcsoló (ACROPORA_PASSWORD_RESET_MAIL) dönt.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_PASSWORD_RESET_SETTING_KEY),
  },
  [MAIL_EVENT_NEWSLETTER_SUBSCRIBE_SETTING_KEY]: {
    key: MAIL_EVENT_NEWSLETTER_SUBSCRIBE_SETTING_KEY,
    description: "A hírlevél-feliratkozás levelei: 1 megy, 0 nem megy. Nincs érték: a környezeti kapcsoló (ACROPORA_NEWSLETTER_CONFIRM_MAIL) dönt.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_NEWSLETTER_SUBSCRIBE_SETTING_KEY),
  },
  [MAIL_EVENT_FORM_RECEIVED_SETTING_KEY]: {
    key: MAIL_EVENT_FORM_RECEIVED_SETTING_KEY,
    description: "Az űrlap-beküldések visszaigazoló levelei a vevőnek (hibabejelentés, elállás): 1 megy, 0 nem megy. Nincs érték: a levelek a korábbi módon mennek.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_FORM_RECEIVED_SETTING_KEY),
  },
  [MAIL_EVENT_ORDER_STOCKING_SETTING_KEY]: {
    key: MAIL_EVENT_ORDER_STOCKING_SETTING_KEY,
    description: "A „Készletezés” állapot levele a vevőnek: 1 megy, 0 nem megy. Nincs érték: a levél a korábbi módon megy.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_ORDER_STOCKING_SETTING_KEY),
  },
  [MAIL_EVENT_GIFT_CARD_SURPLUS_SETTING_KEY]: {
    key: MAIL_EVENT_GIFT_CARD_SURPLUS_SETTING_KEY,
    description: "Az ajándékkártyára visszaírt összeg levele a vevőnek: 1 megy, 0 nem megy. Nincs érték: nem megy, hacsak a környezet be nem kapcsolja.",
    normalize: (raw) => normalizeSwitch(raw, MAIL_EVENT_GIFT_CARD_SURPLUS_SETTING_KEY),
  },
  [SUTYERAK_ENABLED_SETTING_KEY]: {
    key: SUTYERAK_ENABLED_SETTING_KEY,
    description: "Sutyerák, a bolt AI segítője: 1 bekapcsolva, 0 kikapcsolva. Alapból ki van kapcsolva.",
    normalize: (raw) => normalizeSwitch(raw, SUTYERAK_ENABLED_SETTING_KEY),
    defaultValue: 0,
  },
  [SUTYERAK_GUEST_QUESTIONS_SETTING_KEY]: wholeDefinition(
    SUTYERAK_GUEST_QUESTIONS_SETTING_KEY,
    "Hány kérdést tehet fel egy vendég Sutyeráknak, a következő sorban álló számú napon belül.",
    1, 1_000, 10
  ),
  [SUTYERAK_GUEST_DAYS_SETTING_KEY]: wholeDefinition(
    SUTYERAK_GUEST_DAYS_SETTING_KEY,
    "Hány napig számít egy vendég kérdése a keretébe. 1 és 90 nap között.",
    1, SUTYERAK_GUEST_DAYS_MAX, 30
  ),
  [SUTYERAK_ADDRESS_DAILY_SETTING_KEY]: wholeDefinition(
    SUTYERAK_ADDRESS_DAILY_SETTING_KEY,
    "Hány vendégkérdés jöhet naponta egy hálózati címről. Azt fogja meg, aki törli a sütit.",
    1, 100_000, 100
  ),
  [SUTYERAK_GUESTS_DAILY_SETTING_KEY]: wholeDefinition(
    SUTYERAK_GUESTS_DAILY_SETTING_KEY,
    "Hány kérdést tehet fel naponta az összes vendég együtt. Ez zárja felülről a vendégek költségét. 0: vendég nem kérdezhet, belépett vevő igen.",
    0, 100_000, 500
  ),
  [SUTYERAK_CUSTOMER_DAILY_SETTING_KEY]: wholeDefinition(
    SUTYERAK_CUSTOMER_DAILY_SETTING_KEY,
    "Hány kérdést tehet fel naponta egy belépett vevő.",
    1, 100_000, 50
  ),
  [SUTYERAK_CUSTOMERS_DAILY_SETTING_KEY]: wholeDefinition(
    SUTYERAK_CUSTOMERS_DAILY_SETTING_KEY,
    "Hány kérdést tehet fel naponta az összes belépett vevő együtt. Ez zárja felülről a belépett vevők költségét, a vendégek keretétől külön számol. 0: belépett vevő nem kérdezhet, vendég igen.",
    0, 100_000, 1_000
  ),
}

export const isCommerceSettingKey = (key: string): key is CommerceSettingKey =>
  COMMERCE_SETTING_KEYS.includes(key as CommerceSettingKey)

export const assertCommerceSettingKey = (key: string): CommerceSettingKey => {
  if (!isCommerceSettingKey(key)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Unknown commerce setting key: ${key}`
    )
  }

  return key
}

export const normalizeCommerceSettingValue = (
  key: CommerceSettingKey,
  raw: unknown
): number => COMMERCE_SETTING_DEFINITIONS[key].normalize(raw)
