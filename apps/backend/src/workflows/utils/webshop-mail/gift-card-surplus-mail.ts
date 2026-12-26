import { escapeHtml, forint, htmlDocument, SHOP_NAME } from "./format"
import { giftCardUntil } from "./gift-card-mail"
import type { MailToSend } from "./prepare"
import { SHOP_CONTACT } from "./shipped-mail"

/**
 * MONEY BACK ON A GIFT CARD AFTER THE ORDER GOT CHEAPER (card 8580f7f4, after `gift-card-surplus`): how much, and to which card,
 * named by the end of its code (the shop keeps no more of it). Built-in text only, and OFF until the shop turns its event on
 * (`gift_card_surplus` in `events.ts`): the text waits for Balázs's approval.
 */
export type GiftCardSurplusFacts = {
  display_id: number | string
  /** What went back to this card now. */
  amount: number
  code_last4: string
  expires_at: Date | null
}

export const renderGiftCardSurplusMail = (facts: GiftCardSurplusFacts, now: Date) => {
  const subject = `Visszaírás az ajándékkártyádra (#${facts.display_id})`
  const lines = [
    `A #${facts.display_id} rendelésed kevesebbe került, mint amennyit az ajándékkártyáddal fizettél rá, ezért a különbözetet, ${forint(facts.amount)} összeget visszaírtunk a kártyára (a kód vége: ${facts.code_last4}).`,
    "Az összeget ugyanazzal a kóddal használhatod fel a webshop pénztárában.",
    ...(facts.expires_at && facts.expires_at > now ? [`A kártya ${giftCardUntil(facts.expires_at)} használható.`] : []),
    `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`,
  ]
  return {
    subject,
    text: [...lines, SHOP_NAME].join("\n\n"),
    html: htmlDocument(
      [`<h1 style="font-size:22px;">${escapeHtml(subject)}</h1>`, ...lines.map((line) => `<p>${escapeHtml(line)}</p>`)].join("\n")
    ),
  }
}

/** The mail to send. `key` is the write-back's ledger key, so one write-back has one mail. */
export const giftCardSurplusMail = (
  facts: GiftCardSurplusFacts & { order_id: string; email: string; key: string },
  now: Date
): MailToSend => ({
  to: facts.email,
  template: "gift-card-surplus",
  idempotency_key: `gift-card-surplus:${facts.key}`,
  resource_id: facts.order_id,
  content: renderGiftCardSurplusMail(facts, now),
})
