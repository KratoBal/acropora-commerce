import type { OrderBusinessStatus } from "../../../modules/order-business-status/types"
import { webshopMailState } from "../webshop-mail-config"
import type { OrderMoneyPart } from "../order-refunds"
import type { PaymentRole } from "../payment-eligibility"
import { escapeHtml, forint, htmlDocument } from "./format"
import type { MailContent } from "./order-placed-mail"
import type { LoadedOrder, MailToSend } from "./prepare"
import { SHOP_CONTACT } from "./shipped-mail"
import { orderMoneyLines, paidByGiftCardAlone } from "./order-lines"
import { PICKUP_PLACE_LINE } from "./pickup-place"

/**
 * THE STATUS MAILS (Rendelések prompt, point 10; the statuses Balázs marked
 * with an envelope, 2026-09-02: Feldolgozásra vár, Visszaigazolva, Kiszállítás,
 * Átvehető, Megrendelés lezárva).
 *
 * TWO OF THE FIVE ARE ALREADY OTHER MAILS, AND DO NOT GO TWICE:
 * - Feldolgozásra vár is the status an order is PLACED in, and nothing moves
 *   an order back to it. Its mail is the order confirmation (`order-placed`).
 * - Kiszállítás: when the "Feladtuk a csomagodat" mail (`order-shipped`, with
 *   the tracking number) already went for this order, the status mail is
 *   skipped (`shipped_mail_sent`); the customer gets one mail for one parcel.
 *
 * Készletezés alatt and Sikertelenül lezárt rendelés have their own mail since card cdb171a9 (acrobot's order, 2026-12-17: Balázs's UNAS text 6 for
 * the first; the second is our proposal, because "one step closer" would be untrue for a closed order). Both are OS-rendered by default; the built-in
 * text below is the fallback of a shop that renders its own mails.
 *
 * WHAT THEY DO NOT PROMISE: a delivery day, opening hours, a further mail.
 * Amounts are the order's as Medusa booked them, in forint.
 */
export type StatusMailStatus =
  | "confirmed"
  | "stocking"
  | "out_for_delivery"
  | "ready_for_pickup"
  | "closed"
  | "closed_unsuccessfully"

export const STATUS_MAIL_STATUSES: readonly StatusMailStatus[] = [
  "confirmed",
  "stocking",
  "out_for_delivery",
  "ready_for_pickup",
  "closed",
  "closed_unsuccessfully",
]

export const isStatusMailStatus = (status: string): status is StatusMailStatus =>
  (STATUS_MAIL_STATUSES as readonly string[]).includes(status)

export const statusMailTemplate = <S extends StatusMailStatus>(status: S) => `order-status-${status}` as const

/**
 * The notification's `trigger_type`: the history row the mail is about. The
 * notification DTO does not return the idempotency key, so this is how the OS
 * (through `adminStatusDetail`) finds the mail of each history row.
 */
export const statusMailTrigger = (historyId: string) => `order-status:${historyId}`

export const statusMailKey = (orderId: string, historyId: string, resendAt?: number) =>
  `order-status:${orderId}:${historyId}${resendAt === undefined ? "" : `:resend:${resendAt}`}`

const PAYMENT_LABEL: Record<PaymentRole, string> = {
  ONLINE_CARD: "Bankkártya",
  COD: "Utánvét",
  PAY_AT_STORE: "Fizetés a boltban",
  BANK_TRANSFER: "Előre utalás",
}

/**
 * WHAT GOES BACK, IN THE ORDER PAGE'S OWN WORDS (the storefront's `guestOrder.refunds`; the spec holds the two together). The mail
 * used to say of every closed order that the card's hold is released: untrue for a charged card, and silent about the gift card
 * and the transfer (card 3d48e648).
 */
const REFUND_WORDS: Record<OrderMoneyPart["kind"], { done: string; pending: string }> = {
  gift_card: { done: "Visszaírtuk az ajándékkártyádra", pending: "Visszaírjuk az ajándékkártyádra" },
  card: { done: "Visszatérítettük a bankkártyádra", pending: "Visszatérítjük a bankkártyádra" },
  card_hold: { done: "Feloldottuk a zárolást a bankkártyádon", pending: "Feloldódik a zárolás a bankkártyádon" },
  transfer: { done: "Visszautaltuk a bankszámládra", pending: "Visszautaljuk a bankszámládra" },
  other: { done: "Visszatérítettük", pending: "Visszatérítjük" },
}
const BANK_NOTE = "Hogy a bankod mikor írja jóvá a számládon, az a banktól függ."

/** The mail's lines on the money; `null`: it could not be read, so nothing is claimed about how it goes back. */
export const refundLines = (refunds: readonly OrderMoneyPart[] | null): string[] =>
  refunds === null
    ? ["Ha a rendelésre már fizettél, a pénzedet visszakapod."]
    : [
        ...refunds.map(({ kind, amount, done }) => `${REFUND_WORDS[kind][done ? "done" : "pending"]}: ${forint(amount)}`),
        ...(refunds.some((part) => part.kind === "card" && part.done) ? [BANK_NOTE] : []),
      ]

type StatusCopy = { eyebrow: string; title: string; subject: string; lead: string[] }

/** Ours, a proposal (Balázs approves, before the letters go live): the live-animal part of a mixed cart that was never made. */
export const PICKUP_DROPPED_LINE = "A bolti átvételes rész rendelése nem jött létre, ezért az is elmarad."

const copy = (
  status: StatusMailStatus,
  order: LoadedOrder,
  refunds: readonly OrderMoneyPart[] | null,
  pickupDropped: boolean
): StatusCopy => {
  const id = `#${order.display_id}`
  const method = order.shipping.map((method) => method.name).filter(Boolean)[0]
  switch (status) {
    case "confirmed":
      return {
        eyebrow: "RENDELÉS VISSZAIGAZOLVA",
        title: "Visszaigazoltuk a rendelésedet",
        subject: `Visszaigazoltuk a rendelésedet (${id})`,
        // a gift card is not made up: it goes by e-mail (card 125456f5)
        lead: [`A rendelésedet átnéztük és visszaigazoltuk. ${order.digital ? "Az ajándékkártyát e-mailben küldjük el." : "Most összekészítjük."}`],
      }
    case "stocking":
      return {
        eyebrow: "FELDOLGOZÁS ALATT",
        title: "A rendelésed egy lépéssel közelebb került",
        subject: `Egy lépéssel közelebb a rendelésed (${id})`,
        // Balázs's UNAS status text (2026-12-17, text 6), word for word, the typo included: it is on his list
        lead: [
          "Igen, jól olvastad!",
          "A rendelésed egy lépéssel közelebb közelebb került hozzád! Gőzerővel dolgozunk, hogy mihamarabb megkapd a szuper termékeket, amiket választottál.",
        ],
      }
    case "out_for_delivery":
      return {
        eyebrow: "ÚTON VAN",
        title: "Úton van a rendelésed",
        subject: `Úton van a rendelésed (${id})`,
        lead: [
          "A rendelésedet átadtuk a szállítónak.",
          ...(method ? [`Szállítási mód: ${method}`] : []),
        ],
      }
    case "ready_for_pickup":
      return {
        eyebrow: "ÁTVEHETŐ",
        title: "Átveheted a rendelésedet",
        subject: `Átvehető a rendelésed (${id})`,
        lead: [
          "A rendelésed elkészült, átveheted.",
          ...(method ? [`Átvétel: ${method}`] : []),
          PICKUP_PLACE_LINE,
        ],
      }
    case "closed":
      return {
        eyebrow: "RENDELÉS LEZÁRVA",
        title: "Köszönjük a vásárlást!",
        subject: `Köszönjük a vásárlást (${id})`,
        lead: ["A rendelésedet lezártuk. Köszönjük, hogy nálunk vásároltál!"],
      }
    case "closed_unsuccessfully":
      return {
        eyebrow: "RENDELÉS LEZÁRVA",
        title: "A rendelésedet nem tudtuk teljesíteni",
        subject: `A rendelésedet nem tudtuk teljesíteni (${id})`,
        // ours, a proposal (Balázs approves); then what goes back, part by part, and nothing when no money came
        lead: [
          "A rendelésedet sajnos nem tudtuk teljesíteni, ezért lezártuk.",
          ...(pickupDropped ? [PICKUP_DROPPED_LINE] : []),
          ...refundLines(refunds),
        ],
      }
  }
}

/** The amount still due on pickup: cash on delivery on the way, paying at the shop on collection. */
const dueOnPickup = (status: StatusMailStatus, order: LoadedOrder): number | null => {
  if (status === "out_for_delivery" && order.payment === "COD") return order.total
  if (status === "ready_for_pickup" && order.payment === "PAY_AT_STORE") return order.total
  return null
}

export const renderStatusMail = (
  status: StatusMailStatus,
  order: LoadedOrder,
  refunds: readonly OrderMoneyPart[] | null = null,
  pickupDropped = false
): MailContent => {
  const words = copy(status, order, refunds, pickupDropped)
  const due = dueOnPickup(status, order)
  const lines = [
    ...orderMoneyLines(order),
    `Végösszeg: ${forint(order.total)}`,
    ...(order.payment ? [`Fizetés: ${PAYMENT_LABEL[order.payment]}`] : []),
    ...(paidByGiftCardAlone(order) ? ["Fizetés: Ajándékkártya"] : []),
  ]

  const text = [
    words.eyebrow,
    `${words.title}\nRendelés: #${order.display_id}`,
    words.lead.join("\n"),
    ...(due !== null ? [`ÁTVÉTELKOR FIZETENDŐ: ${forint(due)}`] : []),
    ["A rendelésed:", ...lines.map((line) => `- ${line}`)].join("\n"),
    `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`,
  ].join("\n\n")

  const dueBlock =
    due !== null
      ? `<div style="margin-top:16px;border:1px solid #d97b2f;background:#fdf3ea;padding:14px 16px;">` +
        `<p style="margin:0;color:#d97b2f;font-size:11px;font-weight:bold;letter-spacing:0.08em;">ÁTVÉTELKOR FIZETENDŐ</p>` +
        `<p style="margin:6px 0 0;font-size:20px;font-weight:bold;">${escapeHtml(forint(due))}</p></div>`
      : ""

  const html = htmlDocument(
    [
      `<p style="margin:0;color:#d97b2f;font-size:11px;font-weight:bold;letter-spacing:0.08em;">${escapeHtml(words.eyebrow)}</p>`,
      `<h1 style="font-size:26px;margin:8px 0 4px;">${escapeHtml(words.title)}</h1>`,
      `<p style="margin:0;color:#6b7280;">Rendelés: #${escapeHtml(String(order.display_id))}</p>`,
      ...words.lead.map((line) => `<p>${escapeHtml(line)}</p>`),
      dueBlock,
      `<h2 style="font-size:16px;margin:20px 0 8px;">A rendelésed</h2>`,
      `<ul style="padding-left:18px;margin:0;">${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
      `<p style="margin-top:24px;color:#6b7280;font-size:12px;">Kérdésed van? Írj nekünk: ${escapeHtml(SHOP_CONTACT)}</p>`,
    ].join("\n")
  )

  return { subject: words.subject, text, html }
}

export type StatusMailDeps = {
  loadOrder(orderId: string): Promise<LoadedOrder | null>
  alreadySent(idempotencyKey: string): Promise<boolean>
  /** A "Feladtuk" mail (`order-shipped`) that did not fail, for this order. */
  shippedMailSent(orderId: string): Promise<boolean>
  /** Every part of the money of an order just closed as unsuccessful; `null` when it cannot be read. Never throws. */
  refundsOf(orderId: string): Promise<OrderMoneyPart[] | null>
  /** The order is the shipped part of a mixed cart whose pickup order was never made. Never throws. */
  pickupDroppedOf(orderId: string): Promise<boolean>
}

export type StatusMailSkip =
  | "mail_off"
  | "no_mail_for_status"
  | "no_email"
  | "already_sent"
  | "shipped_mail_sent"
  | "order_missing"

export type StatusMailResult =
  | { status: "skip"; reason: StatusMailSkip }
  | { status: "send"; mail: MailToSend }

/**
 * The mail of ONE status change (one history row). Idempotent on the row: a
 * retried call sends nothing more. A resend (`resendAt`) is a new key on the
 * same row, so it goes again even after a success.
 */
export const prepareStatusMail = async (
  input: { orderId: string; status: OrderBusinessStatus; historyId: string; resendAt?: number },
  deps: StatusMailDeps,
  env: NodeJS.ProcessEnv = process.env
): Promise<StatusMailResult> => {
  if (webshopMailState(env) !== "on") return { status: "skip", reason: "mail_off" }
  const status = input.status
  if (!isStatusMailStatus(status)) return { status: "skip", reason: "no_mail_for_status" }

  const key = statusMailKey(input.orderId, input.historyId, input.resendAt)
  if (input.resendAt === undefined && (await deps.alreadySent(key))) {
    return { status: "skip", reason: "already_sent" }
  }
  if (status === "out_for_delivery" && input.resendAt === undefined && (await deps.shippedMailSent(input.orderId))) {
    return { status: "skip", reason: "shipped_mail_sent" }
  }

  const order = await deps.loadOrder(input.orderId)
  if (!order) return { status: "skip", reason: "order_missing" }
  const to = order.email?.trim()
  if (!to) return { status: "skip", reason: "no_email" }
  const refunds = status === "closed_unsuccessfully" ? await deps.refundsOf(order.id) : null
  const pickupDropped = status === "closed_unsuccessfully" && (await deps.pickupDroppedOf(order.id))

  return {
    status: "send",
    mail: {
      to,
      template: statusMailTemplate(status),
      trigger: statusMailTrigger(input.historyId),
      idempotency_key: key,
      resource_id: order.id,
      content: renderStatusMail(status, order, refunds, pickupDropped),
      render:
        status === "closed_unsuccessfully"
          ? {
              template: statusMailTemplate(status),
              facts: { order, refunds, ...(pickupDropped ? { pickup_dropped: true } : {}) },
            }
          : { template: statusMailTemplate(status), facts: { order } },
    },
  }
}
