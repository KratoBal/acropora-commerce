import { escapeHtml, forint, htmlDocument, SHOP_NAME } from "./format"
import type { MailContent } from "./order-placed-mail"
import { SHOP_CONTACT } from "./shipped-mail"

/**
 * THE GIFT CARD'S THREE MAILS (card fc2b3d19, slice S2), built-in text only: the code mail must not go through the outbox's stored
 * facts (`gift-card-purchase-run.ts`). The code mail shows the design's picture when it has one (slice S3).
 *
 *   purchased   to the buyer, once the money is taken: what was bought, for whom, when it goes; NO CODE
 *   code        to the recipient (or the buyer, "to self"): the amount, the text, from whom, the code, until when, where to use it
 *   delivered   to the buyer, when the code mail went to someone else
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

const paragraphs = (lines: string[]) => lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n")

const orderRef = (displayId: number | null) => (displayId !== null ? ` (#${displayId})` : "")

export type GiftCardPurchasedFacts = {
  display_id: number | null
  amount: number
  recipient_email: string | null
  to_self: boolean
  send_at: Date | null
  expires_at: Date
}

export const renderGiftCardPurchasedMail = (facts: GiftCardPurchasedFacts): MailContent => {
  const subject = `Megvetted az ajándékkártyát${orderRef(facts.display_id)}`
  const whom = facts.to_self || !facts.recipient_email ? "neked, erre a címre" : `a(z) ${facts.recipient_email} címre`
  const when = facts.send_at ? `${giftCardMoment(facts.send_at)} órakor` : "most, néhány percen belül"
  const lines = [
    `Köszönjük! A ${forint(facts.amount)} értékű ajándékkártya árát levontuk a kártyádról.`,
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
}

export const renderGiftCardCodeMail = (facts: GiftCardCodeFacts): MailContent => {
  const subject = facts.to_self ? "Az ajándékkártyád" : "Ajándékkártyát kaptál"
  const from = facts.from_name.trim()
  const message = facts.message.trim()
  const where = facts.shop_url
    ? `A ${facts.shop_url} webshopban a pénztárnál add meg a kódot, és a kártya egyenlege a rendelés árából lejön.`
    : "A webshopban a pénztárnál add meg a kódot, és a kártya egyenlege a rendelés árából lejön."
  const head = [
    `${forint(facts.amount)} értékű ajándékkártya${from ? `, tőle: ${from}` : ""}.`,
    ...(message ? [message] : []),
  ]
  const tail = [where, `Felhasználható ${giftCardUntil(facts.expires_at)}, több részletben is.`, `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`]
  const text = [...head, `A kód: ${facts.code}`, ...tail, SHOP_NAME].join("\n\n")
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
}

export const renderGiftCardDeliveredMail = (facts: GiftCardDeliveredFacts): MailContent => {
  const subject = `Elküldtük az ajándékkártyát${orderRef(facts.display_id)}`
  const lines = [
    `A ${forint(facts.amount)} értékű ajándékkártyát elküldtük a(z) ${facts.recipient_email} címre.`,
    "Ha a címzett nem találja, nézze meg a levélszemét mappát is, vagy írj nekünk.",
    `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`,
  ]
  return {
    subject,
    text: [...lines, SHOP_NAME].join("\n\n"),
    html: htmlDocument(`<h1 style="font-size:22px;">${escapeHtml(subject)}</h1>\n${paragraphs(lines)}`),
  }
}
