import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

import { customerOrigin, logUnknownOrigin } from "../workflows/utils/customer-import/created-by-import"
import { grantLoyaltyBonuses } from "../workflows/utils/loyalty/grant-bonuses"
import { notifyCustomerRegistered } from "../workflows/utils/webshop-mail/account-mails"

/**
 * A REGISTRATION PAYS THE SIGN-UP BONUS (card dfb79916; the old shop: 500 points), and the newsletter bonus too when the address was
 * confirmed earlier. A guest checkout's customer record (`has_account` false) pays nothing, and nothing is credited while the
 * accrual's master switch is off (`grantLoyaltyBonuses`). The function never throws, so a failing ledger cannot fail the
 * registration; it logs what to credit by hand.
 *
 * THEN THE WELCOME MAIL (card cdb171a9; Balázs's UNAS text 1), with the points the sign-up bonus REALLY credited just now (a repeat or an
 * off switch credits nothing, and the mail then says nothing about points). It is the same subscriber on purpose: the mail needs the
 * outcome, and two subscribers would race. The mail never throws either.
 *
 * NOT FOR A CUSTOMER THE UNAS IMPORT MADE (K6, `customerOrigin`): the import creates the old customers through the same event, and
 * they are no new registrations: no welcome mail, no sign-up bonus (their points come over as the K7 opening balance). When the origin
 * cannot be read, nothing is sent or credited either: the line it logs lets a real registration be made good by hand.
 */
export default async function customerCreatedLoyaltyBonus({ event, container }: SubscriberArgs<{ id: string }>) {
  const customerId = event.data?.id
  if (!customerId) return
  const { origin, error } = await customerOrigin(container, customerId)
  if (origin === "unknown") logUnknownOrigin(container, customerId, "loyalty bonus and welcome mail", error)
  if (origin !== "registration") return
  const outcomes = await grantLoyaltyBonuses(container, customerId)
  const signup = outcomes.signup
  await notifyCustomerRegistered(container, {
    customer_id: customerId,
    loyalty_points: signup.status === "credited" && !signup.repeated ? signup.points : null,
  })
}

export const config: SubscriberConfig = {
  event: "customer.created",
}
