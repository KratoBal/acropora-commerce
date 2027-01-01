import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { anonymizedBefore, deleteCustomerAccount } from "../../../../../workflows/utils/account-deletion/delete-account"
import { accountDeletionDeps } from "../../../../../workflows/utils/account-deletion/deps"
import { addressKnown } from "../../../../../workflows/utils/customer-address/known-address"
import { notifyCustomerDeleted } from "../../../../../workflows/utils/webshop-mail/account-mails"
import { customerNameOf } from "../../../../../workflows/utils/webshop-mail/facts"
import type { AdminDeleteCustomerAccountType } from "./validators"

export const STAFF_FORFEIT_REASON = "A fiókot a vevő kérésére munkatárs törölte: a pontok a fiókkal együtt megszűntek."

type Row = {
  id: string
  email: string | null
  has_account: boolean
  metadata?: Record<string, unknown> | null
}

/**
 * POST /admin/customers/:id/delete-account
 *
 * A STAFF MEMBER DELETES AN ACCOUNT AT THE CUSTOMER'S REQUEST (card 73bc282f). The same deletion as the customer's own button
 * (`delete-account.ts`: what goes, what stays), for an account nobody has signed in to yet as well: Medusa's own
 * `DELETE /admin/customers/:id` answers 404 for one without a sign-in, and where it runs, it leaves the personal data on the row.
 *
 * WHO MAY CALL IT: a secret API key (the OS's server), not a signed-in admin: the OS asks for the confirmation and keeps who did it.
 *
 * NOTHING IS TAKEN BACK, so the caller names the address it means; a different one is 409, and the answer does not say what is stored.
 * A row anonymized before has no address to compare: the call finishes what is left of the deletion. Its mail cannot go any more
 * (`mail: "address_gone"`): the staff member tells the customer. An old row whose address a live account has is emptied alone
 * (`mail: "live_account"`): there is nobody to tell, the live account stays as it is.
 *
 * 200 deleted; 400 a guest's record (it belongs to its order); 403 not an API key; 404 no such customer; 409 another address.
 */
export const POST = async (req: AuthenticatedMedusaRequest<AdminDeleteCustomerAccountType>, res: MedusaResponse) => {
  if (req.auth_context?.actor_type !== "api-key") {
    res.status(403).json({ type: "not_allowed", message: "Only a secret API key may delete an account." })
    return
  }
  const { email, actor } = req.validatedBody
  const customerId = req.params.id!
  const [row] = (await req.scope
    .resolve(Modules.CUSTOMER)
    .listCustomers(
      { id: customerId },
      { select: ["id", "email", "has_account", "metadata"], take: 1, withDeleted: true }
    )) as unknown as Row[]
  if (!row) {
    res.status(404).json({ type: "not_found", message: "Nincs ilyen vevő." })
    return
  }
  if (!row.has_account) {
    res.status(400).json({ type: "invalid_data", code: "no_account", message: "Ez a vevő nem fiók, hanem egy vendég rendelés adata." })
    return
  }
  const repeated = anonymizedBefore(row)
  if (!repeated && row.email?.trim().toLowerCase() !== email.toLowerCase()) {
    res.status(409).json({ type: "conflict", code: "email_mismatch", message: "A fiók e-mail-címe nem ez." })
    return
  }

  // read before the deletion empties the row, like at the customer's own button
  const known = !repeated && (await addressKnown(req.scope, row))
  const result = await deleteCustomerAccount(customerId, accountDeletionDeps(req.scope, { actor, reason: STAFF_FORFEIT_REASON }))
  let mail: string = repeated ? "address_gone" : result.liveAccount ? "live_account" : "address_not_known"
  if (known && !result.liveAccount) {
    const sent = await notifyCustomerDeleted(req.scope, {
      customer_id: customerId,
      email: result.email,
      name: (locale) => customerNameOf(result, locale),
      language: result.language,
    })
    mail = sent.sent ? "sent" : sent.reason
  }
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER) as { info(message: string): void }
  logger.info(
    `Fiók törlése a vevő kérésére: ${customerId}, munkatárs ${actor} (hűségpont ${result.loyaltyForfeited} megszűnt, hírlevél ${result.newsletterLeft ? "leiratkozva" : "nem volt feliratkozva"}, belépés ${result.authIdentitiesDeleted} törölve, ${result.authIdentitiesUnlinked} leválasztva, fiók-levél ${result.mailsScrubbed} ürítve, OS ${result.os}, levél ${mail}${repeated ? ", ismétlés" : ""})`
  )
  res.json({
    deleted: true,
    repeated,
    loyalty_forfeited: result.loyaltyForfeited,
    newsletter_left: result.newsletterLeft,
    os: result.os,
    mail,
  })
}
