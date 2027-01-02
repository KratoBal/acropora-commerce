import { escapeHtml, forint, htmlDocument } from "../webshop-mail/format"
import type { MailContent } from "../webshop-mail/order-placed-mail"
import { deadlineDay } from "../webshop-mail/payment-link-mail"
import type { MailToSend } from "../webshop-mail/prepare"
import { SHOP_CONTACT } from "../webshop-mail/shipped-mail"
import { contactAnswersOf, type StaffCart } from "./link"

/**
 * THE TELEPHONE-ORDER LINK'S MAIL. The shop writes it itself and it never
 * enters the outbox: the outbox would store the link, and the database keeps
 * only the token's hash. It names the items and their price, nothing about the
 * person: a mistyped address gets no name and no address.
 */
export const STAFF_CART_LINK_TEMPLATE = "staff-cart-link" as const

const lineText = (line: StaffCart["items"][number]) => {
  // a single-variant product's variant is named like the product
  const named = line.variant_title && line.variant_title !== line.product_title && line.variant_title !== "Default variant"
  const variant = named ? ` (${line.variant_title})` : ""
  return `${line.quantity} x ${line.product_title ?? line.title ?? ""}${variant}: ${forint(line.total)}`
}

/** The mail asks for what this cart can be opened with, not for what it does not have. */
const askedFor = (address: StaffCart["shipping_address"]): string => {
  const answers = contactAnswersOf(address)
  if (answers.length === 2) return "az irányítószámodat vagy a telefonszámodat"
  return answers[0] === "phone" ? "a telefonszámodat" : "az irányítószámodat"
}

/** The plain-text mail has a link where the HTML one has a button. */
const opening = (by: "lenti gombbal" | "lenti linken") =>
  `Telefonos egyeztetésünk alapján összeállítottuk a kosaradat. A ${by} megnyithatod, és a pénztárban te adod le a rendelést.`

export const renderStaffCartMail = (cart: StaffCart, url: string, expiresAt: string): MailContent => {
  const title = "Összeállítottuk a kosaradat"
  const lead = [
    `A megnyitáskor ${askedFor(cart.shipping_address)} kérjük. A szállítási díjat a pénztárban látod.`,
    `A link ${deadlineDay(expiresAt)} végéig érvényes. Az árak a megnyitáskor érvényesek, a készletet és az egyedi darabokat a link nem tartja fenn.`,
  ]
  const lines = cart.items.map(lineText)
  const total = `Tételek összesen: ${forint(cart.item_total)}`

  const text = [
    title,
    [opening("lenti linken"), ...lead].join("\n\n"),
    [...lines.map((line) => `- ${line}`), total].join("\n"),
    `A kosár megnyitása: ${url}`,
    `Kérdésed van? Írj nekünk: ${SHOP_CONTACT}`,
  ].join("\n\n")

  const html = htmlDocument(
    [
      `<h1 style="font-size:26px;margin:8px 0 4px;">${escapeHtml(title)}</h1>`,
      ...[opening("lenti gombbal"), ...lead].map((line) => `<p>${escapeHtml(line)}</p>`),
      `<ul style="padding-left:18px;margin:16px 0 0;">${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`,
      `<p style="font-weight:bold;">${escapeHtml(total)}</p>`,
      `<p style="margin:16px 0 0;"><a href="${escapeHtml(url)}" style="display:block;background:#0f1720;color:#ffffff;text-align:center;padding:12px 16px;text-decoration:none;font-weight:bold;">A kosár megnyitása</a></p>`,
      `<p style="margin-top:24px;color:#6b7280;font-size:12px;">Kérdésed van? Írj nekünk: ${escapeHtml(SHOP_CONTACT)}</p>`,
    ].join("\n")
  )

  return { subject: title, text, html }
}

export const staffCartMail = (cart: StaffCart, url: string, expiresAt: string, sentAt: string): MailToSend => ({
  to: cart.email!,
  template: STAFF_CART_LINK_TEMPLATE,
  idempotency_key: `${STAFF_CART_LINK_TEMPLATE}:${cart.id}:${sentAt}`,
  resource_id: cart.id,
  content: renderStaffCartMail(cart, url, expiresAt),
})
