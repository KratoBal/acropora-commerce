import type { OrderLocale } from "../order-locale"
import { escapeHtml, forint, htmlDocument, huArticle, SHOP_NAME } from "./format"
import type { MailContent } from "./order-placed-mail"
import { SHOP_CONTACT } from "./shipped-mail"

/**
 * THE GIFT CARD'S THREE MAILS (card fc2b3d19, slice S2), built-in text only: the code mail must not go through the outbox's stored
 * facts (`gift-card-purchase-run.ts`). The code mail shows the design's picture when it has one (slice S3).
 *
 *   purchased   to the buyer, once the money is taken: what was bought, for whom, when it goes; NO CODE
 *   code        to the recipient (or the buyer, "to self"): the amount, the text, from whom, the code, until when, where to use it
 *   delivered   to the buyer, when the code mail went to someone else
 *
 * IN THE ORDER'S LANGUAGE (card 125456f5): an English order's three mails are English; without a language they are Hungarian.
 */

/** "2026. december 24.", the shop's own calendar day. */
export const giftCardDay = (date: Date): string =>
  new Intl.DateTimeFormat("hu-HU", { timeZone: "Europe/Budapest", year: "numeric", month: "long", day: "numeric" }).format(date)

/** "2026. december 24-ig": the day's closing dot gives way to the suffix. */
export const giftCardUntil = (date: Date): string => `${giftCardDay(date).replace(/\.$/, "")}-ig`

/** "2026. december 24. 08:00", the shop's own clock. */
export const giftCardMoment = (date: Date): string =>
  new Intl.DateTimeFormat("hu-HU", {
    timeZone: "Europe/Budapest",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)

/** "24 December 2026", "24 December 2026 at 08:00", the shop's own clock, for an English mail. */
const englishDay = (date: Date, time = false): string =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Budapest",
    year: "numeric",
    month: "long",
    day: "numeric",
    ...(time ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}),
  }).format(date)

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

const paragraphs = (lines: string[]) => lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n")

const orderRef = (displayId: number | null) => (displayId !== null ? ` (#${displayId})` : "")

export type GiftCardPurchasedFacts = {
  display_id: number | null
  amount: number
  recipient_email: string | null
  to_self: boolean
  send_at: Date | null
  expires_at: Date
  locale?: OrderLocale
}

export const renderGiftCardPurchasedMail = (facts: GiftCardPurchasedFacts): MailContent => {
  const english = facts.locale === "en"
  const toSelf = facts.to_self || !facts.recipient_email
  const subject = `${english ? "You bought a gift card" : "Megvetted az ajándékkártyát"}${orderRef(facts.display_id)}`
  const whom = toSelf ? "neked, erre a címre" : `a(z) ${facts.recipient_email} címre`
  const when = facts.send_at ? `${giftCardMoment(facts.send_at)} órakor` : "most, néhány percen belül"
  const lines = english
    ? [
        `Thank you! We have charged ${forint(facts.amount)} to your card for the gift card.`,
        `We will send the card ${toSelf ? "to you, at this address" : `to ${facts.recipient_email}`} ${facts.send_at ? `on ${englishDay(facts.send_at, true)}` : "now, within a few minutes"}. The email carries the code you can pay with in the webshop.`,
        `The card can be used until ${englishDay(facts.expires_at)}.`,
        `Questions? Write to us: ${SHOP_CONTACT}`,
      ]
    : [
        `Köszönjük! ${capital(huArticle(facts.amount))} ${forint(facts.amount)} értékű ajándékkártya árát levontuk a kártyádról.`,
        `A kártyát ${when} küldjük el ${whom}. A levélben lesz a kód, amellyel a webshopban fizetni lehet.`,
        `A kártya ${giftCardUntil(facts.expires_at)} használható.`,
        `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`,
      ]
  return {
    subject,
    text: [...lines, SHOP_NAME].join("\n\n"),
    html: htmlDocument(`<h1 style="font-size:22px;">${escapeHtml(subject)}</h1>\n${paragraphs(lines)}`),
  }
}

export type GiftCardCodeFacts = {
  amount: number
  code: string
  message: string
  from_name: string
  to_self: boolean
  expires_at: Date
  shop_url: string | null
  /** The design's picture, absolute https (slice S3); null or missing: the mail shows none. */
  image_url?: string | null
  locale?: OrderLocale
}

export const renderGiftCardCodeMail = (facts: GiftCardCodeFacts): MailContent => {
  const english = facts.locale === "en"
  const subject = english
    ? facts.to_self
      ? "Your gift card"
      : "You have received a gift card"
    : facts.to_self
      ? "Az ajándékkártyád"
      : "Ajándékkártyát kaptál"
  const from = facts.from_name.trim()
  const message = facts.message.trim()
  const address = facts.shop_url ? `${facts.shop_url} ` : ""
  const where = english
    ? `At checkout in the ${address}webshop enter the code, and the card's balance comes off the price of the order.`
    : facts.shop_url
      ? `A ${facts.shop_url} webshopban a kosárban vagy a pénztárban add meg a kódot, és a kártya egyenlegét levonjuk a rendelés árából.`
      : "A webshopban a kosárban vagy a pénztárban add meg a kódot, és a kártya egyenlegét levonjuk a rendelés árából."
  const head = [
    english
      ? `A gift card worth ${forint(facts.amount)}${from ? `, from: ${from}` : ""}.`
      : `${forint(facts.amount)} értékű ajándékkártya${from ? `, tőle: ${from}` : ""}.`,
    ...(message ? [message] : []),
  ]
  const tail = english
    ? [where, `It can be used until ${englishDay(facts.expires_at)}, in several parts too.`, `Questions? Write to us: ${SHOP_CONTACT}`]
    : [where, `Felhasználható ${giftCardUntil(facts.expires_at)}, több részletben is.`, `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`]
  const text = [...head, `${english ? "The code" : "A kód"}: ${facts.code}`, ...tail, SHOP_NAME].join("\n\n")
  const html = htmlDocument(
    [
      `<h1 style="font-size:22px;">${escapeHtml(subject)}</h1>`,
      ...(facts.image_url && /^https:\/\//.test(facts.image_url)
        ? [`<img src="${escapeHtml(facts.image_url)}" alt="" width="480" style="display:block;max-width:100%;margin:8px 0 16px;" />`]
        : []),
      paragraphs(head),
      `<p style="margin:16px 0;font-size:22px;font-weight:bold;letter-spacing:0.08em;">${escapeHtml(facts.code)}</p>`,
      paragraphs(tail),
    ].join("\n")
  )
  return { subject, text, html }
}

export type GiftCardDeliveredFacts = {
  display_id: number | null
  amount: number
  recipient_email: string
  locale?: OrderLocale
}

export const renderGiftCardDeliveredMail = (facts: GiftCardDeliveredFacts): MailContent => {
  const english = facts.locale === "en"
  const subject = `${english ? "We have sent the gift card" : "Elküldtük az ajándékkártyát"}${orderRef(facts.display_id)}`
  const lines = english
    ? [
        `We have sent the gift card worth ${forint(facts.amount)} to ${facts.recipient_email}.`,
        "If the recipient cannot find it, ask them to look in the spam folder, or write to us.",
        `Questions? Write to us: ${SHOP_CONTACT}`,
      ]
    : [
        `${capital(huArticle(facts.amount))} ${forint(facts.amount)} értékű ajándékkártyát elküldtük a(z) ${facts.recipient_email} címre.`,
        "Ha a címzett nem találja a levelet, kérd meg, hogy nézze meg a levélszemét mappát is, vagy írj nekünk.",
        `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`,
      ]
  return {
    subject,
    text: [...lines, SHOP_NAME].join("\n\n"),
    html: htmlDocument(`<h1 style="font-size:22px;">${escapeHtml(subject)}</h1>\n${paragraphs(lines)}`),
  }
}
