import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { createRateLimiter, type CountingRateLimiter } from "../../../api/store/newsletter-subscriptions/rate-limit"
import { errorText } from "../error-text"
import { type PaymentLinkConfig, paymentLinkConfig } from "../order-payment/link-config"
import { mailEventEnabledForTemplate } from "../webshop-mail/events"
import type { MailToSend } from "../webshop-mail/prepare"
import { operationsOrSkip, sendShopMail } from "../webshop-mail/send"
import { assertLinkable, newStaffLink, STAFF_LINK_METADATA_KEY, type StaffCart, type StaffLinkOperations } from "./link"
import { STAFF_CART_LINK_TEMPLATE, staffCartMail } from "./mail"

/** The storefront page the link opens. The token is in the FRAGMENT, which no server gets: it stays out of access logs. */
export const STAFF_CART_LINK_PATH = "hu/kosar-link"

export const staffCartLinkUrl = (config: PaymentLinkConfig, token: string) =>
  `${config.storefrontUrl}/${STAFF_CART_LINK_PATH}#${token}`

/** One mail to one address in two minutes, whichever cart asks. */
export const STAFF_LINK_MAIL_LIMIT = { max: 1, windowMs: 2 * 60 * 1000 }

const mailLimit = createRateLimiter({ name: "staffCartLinkPerAddress", ...STAFF_LINK_MAIL_LIMIT })

export type SendStaffCartLinkDeps = {
  /** The link's settings, or null when no link may be made. */
  config: PaymentLinkConfig | null
  mailOn: () => Promise<boolean>
  limit: Pick<CountingRateLimiter, "take">
  send: (mail: MailToSend) => Promise<void>
  warn: (message: string) => void
  now: () => Date
}

export const sendStaffCartLinkDeps = (container: MedusaContainer): SendStaffCartLinkDeps => ({
  config: paymentLinkConfig(),
  mailOn: async () => operationsOrSkip() && (await mailEventEnabledForTemplate(container, STAFF_CART_LINK_TEMPLATE)),
  limit: mailLimit,
  send: (mail) => sendShopMail(container, mail),
  warn: (message) => container.resolve<Logger>(ContainerRegistrationKeys.LOGGER).warn(message),
  now: () => new Date(),
})

const refuse = (message: string): never => {
  throw new MedusaError(MedusaError.Types.CONFLICT, message)
}

/** The colleague's sentence when the mail failed: the new record already replaced the earlier link's. */
export const STAFF_LINK_MAIL_FAILED_MESSAGE = "A levél nem ment el, a korábbi link sem érvényes, küldd újra."

export type SentStaffCartLink = { sent: boolean; expires_at: string; message: string | null }

export const sendStaffCartLink = async (
  cart: StaffCart,
  actor: string,
  ops: Pick<StaffLinkOperations, "writeMetadata" | "underLock">,
  deps: SendStaffCartLinkDeps
): Promise<SentStaffCartLink> => {
  assertLinkable(cart)
  const config =
    deps.config ??
    refuse(
      "A link nincs beállítva a szerveren (ACROPORA_PAYMENT_LINK_SECRET, ACROPORA_STOREFRONT_URL), ezért nem küldhető."
    )
  if (!(await deps.mailOn())) refuse("A levélküldés ki van kapcsolva, ezért a link nem küldhető.")
  const take = await deps.limit.take(cart.email!.trim().toLowerCase())
  if (!take.allowed) refuse("Erre az e-mail címre most küldtünk linket. Két perc múlva küldhető újra.")

  const { token, record } = newStaffLink(cart.id, actor, config.secret, deps.now())
  // written before the mail: a link that arrives must already open. Under the link's lock, so a wrong answer being counted
  // cannot write the earlier record back over this one; the mail goes outside it
  try {
    await ops.underLock(cart.id, () => ops.writeMetadata(cart.id, STAFF_LINK_METADATA_KEY, record))
  } catch (error) {
    // nothing was written or mailed: the address may be tried again at once
    await take.giveBack()
    throw error
  }
  try {
    await deps.send(staffCartMail(cart, staffCartLinkUrl(config, token), record.expires_at, record.sent_at))
  } catch (error) {
    await take.giveBack()
    // the cart and the error only: a provider's message could carry the mail, and the mail carries the link
    deps.warn(`Staff cart ${cart.id}: the link mail failed (${(error as Error)?.name ?? "error"})`)
    return { sent: false, expires_at: record.expires_at, message: STAFF_LINK_MAIL_FAILED_MESSAGE }
  }
  return { sent: true, expires_at: record.expires_at, message: null }
}
