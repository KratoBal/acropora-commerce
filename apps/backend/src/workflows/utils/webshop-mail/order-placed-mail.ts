import type { LivestockKind } from "../../../modules/shipping-attributes/livestock-kind"
import type { PaymentRole } from "../payment-eligibility"
import { type BuyerCompany, buyerCompanySentence } from "./buyer-company"
import { escapeHtml, forint, htmlDocument, SHOP_NAME } from "./format"
import { orderMoneyLines, paidByGiftCardAlone } from "./order-lines"
import { PICKUP_PLACE_LINE } from "./pickup-place"

/**
 * THE ORDER CONFIRMATION (acrobot 26284), written from the orders as Medusa
 * booked them, in forint.
 *
 * A MIXED CART GETS ONE MAIL FOR ITS TWO ORDERS. The customer placed one cart
 * and paid in one step; the checkout told them it becomes two orders
 * (Balázs, 2026-09-29). One mail that names both, the shipped one first, says
 * the same thing again; two mails for one click would read like two
 * purchases. See `prepareOrderPlacedMail` for when it is sent.
 *
 * WHAT IT DOES NOT PROMISE: a tracking number (the Foxpost prompt, point 11:
 * the number exists only once the parcel is made and handed over in the OS),
 * a further mail, or a time. It says what is true when the order is placed.
 */
export type MailLine = {
  title: string
  quantity: number
  total: number
  /** The line's price before a coupon; only when a coupon changed it. */
  original_total?: number
}

export type MailOrder = {
  display_id: number | string
  items: MailLine[]
  shipping: { name: string; amount: number; original_amount?: number }[]
  total: number
  /*
    What stands between the lines and the total, each only when there is one (so an ordinary order's facts are what they
    were): a coupon's gross discount, what a gift card paid, what points paid. ADDED WITHOUT RAISING THE VERSION: an OS that
    does not know them renders the mail as before.
  */
  discount?: number
  gift_card?: number
  points_credit?: number
  /** money given back on an order that stands: the total is already without it */
  refunded?: number
  payment: PaymentRole | null
  /** The pickup half of a mixed cart (collected in the shop). */
  pickup: boolean
  /**
   * The buyer collects this order in the shop (the store pickup delivery was chosen): no parcel, no tracking number.
   * Absent otherwise; an OS that does not know it renders as before.
   */
  store_pickup?: boolean
  /**
   * The kinds of live animal among the order's lines (V2.6), in the fixed kind
   * order; empty for an order with none. Only the OS-rendered mail reads it
   * (its acclimatisation section): the built-in text does not use it.
   */
  livestock_kinds?: readonly LivestockKind[]
  /** Gift cards only: they go by e-mail, nothing is packed or sent (card 125456f5). Absent otherwise. */
  digital?: boolean
}

export type MailContent = { subject: string; text: string; html: string }

/**
 * A MIXED CART WHOSE PICKUP ORDER COULD NOT BE MADE AT PLACEMENT (card
 * 9bd4da02): `pickup_pending` on the shipped order's confirmation (with the
 * whole shared card hold, when the card was shared), `pickup_followup` on the
 * pickup order's own, later one. Absent otherwise.
 */
export type OrderPlacedExtra = {
  pickup_pending?: { held_total?: number; shipped_part?: number }
  pickup_followup?: { shared_card: boolean }
}

const PAYMENT_LABEL: Record<PaymentRole, string> = {
  ONLINE_CARD: "Bankkártya",
  COD: "Utánvét",
  PAY_AT_STORE: "Fizetés a boltban",
  BANK_TRANSFER: "Előre utalás",
}

const paymentSentence = (role: PaymentRole | null): string | null => {
  switch (role) {
    case "ONLINE_CARD":
      // capture: false; the card is charged when the order is fulfilled
      return "A kártyádon most zároltuk az összeget; a terhelés akkor történik, amikor a rendelést teljesítjük."
    case "COD":
      return "Az összeget a csomag átvételekor fizeted."
    case "PAY_AT_STORE":
      return "Az összeget a boltban, átvételkor fizeted."
    case "BANK_TRANSFER":
      // card bb3a6bd5: the proforma goes by a button in the OS, with an 8-day deadline (Balázs, 2026-10-06)
      return "Az összeget előre, banki átutalással fizeted: a díjbekérőt e-mailben küldjük, 8 napos fizetési határidővel. A rendelést a befizetés beérkezése után teljesítjük."
    default:
      return null
  }
}

/** Collected in the shop: the live-animal half of a mixed cart, or an order with the store pickup delivery. */
const atStore = (order: MailOrder) => !order.digital && (order.pickup || !!order.store_pickup)

const orderTitle = (order: MailOrder) =>
  `Rendelés #${order.display_id}${atStore(order) ? " (átvétel a boltban)" : ""}`

/** The card sentence when the pickup part is not made yet, or is confirmed afterwards; otherwise the usual one. */
const sentenceOf = (order: MailOrder, extra: OrderPlacedExtra): string | null => {
  const { held_total: held, shipped_part: shipped } = extra.pickup_pending ?? {}
  if (order.payment === "ONLINE_CARD" && held !== undefined && shipped !== undefined) {
    // the parts are the payment's own: the order may have been edited since
    return `A kártyádon most zároltuk a teljes összeget: ${forint(held)}, ebből a kiszállítandó rész ${forint(shipped)}, a bolti átvételes rész ${forint(held - shipped)}. A terhelés akkor történik, amikor a rendelést teljesítjük.`
  }
  // a gift card is charged right after the order (`gift-card-purchase-run.ts`, step 2), not when it is fulfilled
  if (order.payment === "ONLINE_CARD" && order.digital) return "Az ajándékkártya árát a rendelés után azonnal levonjuk a kártyádról."
  if (extra.pickup_followup?.shared_card) return "Ezt a korábban zárolt összegből fizeted ki, új zárolás nincs."
  return paymentSentence(order.payment)
}

export const renderOrderPlacedMail = (
  orders: MailOrder[],
  company: BuyerCompany | null = null,
  extra: OrderPlacedExtra = {}
): MailContent => {
  if (!orders.length) throw new Error("An order confirmation needs at least one order")

  const mixed = orders.length > 1
  const ids = orders.map((order) => `#${order.display_id}`)
  const subject = mixed
    ? `Rendeléseid visszaigazolása (${ids.join(" és ")})`
    : `Rendelésed visszaigazolása (${ids[0]})`

  const intro: string[] = ["Köszönjük a rendelésedet!"]
  if (extra.pickup_followup) intro.push("Elkészült a bolti átvételes (élő állatos) rész rendelése is.")
  if (extra.pickup_pending) {
    intro.push("A bolti átvételes (élő állatos) rész rendelése még készül, arról külön visszaigazolást küldünk.")
  }
  if (mixed) {
    intro.push(
      orders.every(atStore)
        ? "Az élő állat miatt két rendelés lett belőle, mindkettőt a boltban veszed át."
        : "Az élő állat miatt két rendelés lett belőle: a kiszállítandó tételeké, és a boltban átvehetőké."
    )
    if (orders.every((order) => order.payment === "ONLINE_CARD")) {
      intro.push("A kártyás fizetés a kettőre együtt, egy lépésben történt.")
    }
  }

  const sections = orders.map((order) => {
    const lines = [
      ...orderMoneyLines(order),
      `Fizetendő: ${forint(order.total)}`,
      ...(order.payment ? [`Fizetés: ${PAYMENT_LABEL[order.payment]}`] : []),
      ...(paidByGiftCardAlone(order) ? ["Fizetés: Ajándékkártya"] : []),
    ]
    const sentence = sentenceOf(order, extra)
    return { title: orderTitle(order), lines, sentence }
  })

  const outro: string[] = []
  if (mixed) {
    outro.push(`Összesen: ${forint(orders.reduce((sum, order) => sum + order.total, 0))}`)
  }
  if (orders.some((order) => order.digital)) {
    outro.push("Az ajándékkártyát e-mailben küldjük el: azonnal, vagy a választott időpontban.")
  }
  const allAtStore = orders.every(atStore)
  const shipped = orders.filter((order) => !atStore(order) && !order.digital)
  if (shipped.length) {
    // an advance bank transfer is packed only after the money has arrived: "we pack your order" would promise it too early
    const transfer = shipped.filter((order) => order.payment === "BANK_TRANSFER")
    outro.push(
      transfer.length === shipped.length
        ? "A rendelésedet a befizetés beérkezése után állítjuk össze. A csomagszámot a csomag feladása után küldjük."
        : "Összekészítjük a rendelésedet. A csomagszámot a csomag feladása után küldjük." +
            (transfer.length ? " Az előre utalással fizetett rendelést a befizetés beérkezése után állítjuk össze." : "")
    )
  }
  // with no parcel at all the shop says where it is collected; the "ready for pickup" status mail tells when
  if (allAtStore) {
    outro.push(
      orders.some((order) => order.payment === "BANK_TRANSFER")
        ? "A rendelésedet a befizetés beérkezése után állítjuk össze, és a boltban veszed át. Szólunk, amikor elkészült."
        : "A rendelésedet a boltban veszed át. Szólunk, amikor elkészült."
    )
  } else if (orders.some((order) => order.pickup)) {
    outro.push("Az élő állatos rendelést a boltban veszed át.")
  } else if (orders.some(atStore)) {
    outro.push("A rendelésedet a boltban veszed át. Szólunk, amikor elkészült.")
  }
  if (orders.some((order) => order.pickup || atStore(order))) outro.push(PICKUP_PLACE_LINE)

  // a company purchase names its company and tax number after the orders (card aba7120c); a private one adds nothing
  const companyLines = company ? [buyerCompanySentence(company)] : []

  const text = [
    intro.join(" "),
    ...sections.map((section) =>
      [section.title, ...section.lines.map((line) => `- ${line}`), ...(section.sentence ? [section.sentence] : [])].join(
        "\n"
      )
    ),
    ...companyLines,
    ...outro,
    SHOP_NAME,
  ].join("\n\n")

  const html = htmlDocument(
    [
      `<p>${intro.map(escapeHtml).join(" ")}</p>`,
      ...sections.map(
        (section) =>
          `<h2 style="font-size:16px;margin:20px 0 8px;">${escapeHtml(section.title)}</h2>` +
          `<ul style="padding-left:18px;margin:0;">${section.lines
            .map((line) => `<li>${escapeHtml(line)}</li>`)
            .join("")}</ul>` +
          (section.sentence ? `<p>${escapeHtml(section.sentence)}</p>` : "")
      ),
      ...companyLines.map((line) => `<p>${escapeHtml(line)}</p>`),
      ...outro.map((line) => `<p>${escapeHtml(line)}</p>`),
    ].join("\n")
  )

  return { subject, text, html }
}
