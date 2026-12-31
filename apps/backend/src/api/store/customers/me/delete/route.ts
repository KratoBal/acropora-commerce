import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import { TOO_MANY_ATTEMPTS, passwordChangeAttempts } from "../../../../attempt-limits"
import { deleteCustomerAccount } from "../../../../../workflows/utils/account-deletion/delete-account"
import { accountDeletionDeps } from "../../../../../workflows/utils/account-deletion/deps"
import { addressKnown } from "../../../../../workflows/utils/customer-address/known-address"
import { notifyCustomerDeleted } from "../../../../../workflows/utils/webshop-mail/account-mails"
import { customerNameOf } from "../../../../../workflows/utils/webshop-mail/facts"
import { StoreDeleteAccountType } from "./validators"

const PROVIDER = "emailpass"

/** The word the customer types to confirm (the Hungarian and the English page's); case and surrounding spaces do not count. */
export const CONFIRMATION_WORDS = ["TÖRLÉS", "DELETE"] as const

export const confirmationAccepted = (value: string): boolean =>
  (CONFIRMATION_WORDS as readonly string[]).includes(value.trim().toLocaleUpperCase("hu-HU"))

/**
 * POST /store/customers/me/delete
 *
 * THE CUSTOMER DELETES THEIR OWN ACCOUNT (Balázs's mail text 4, 2026-12-17; acrobot 76148-76152; what stays and what goes:
 * `delete-account.ts`). The session comes from Medusa's `/store/customers/me*` middleware, so only the signed-in customer's own
 * account can be deleted.
 *
 * THE CONFIRMATION: the typed word always (`TÖRLÉS`, or `DELETE` on the English page), and the current password when the session's
 * sign-in has one. A Google sign-in has no password; for it the word and the fresh session stand. A wrong password is 400 (the
 * session is fine), and the tries count against the same per-account limit as the password change: this route also answers
 * whether a password is right, so the two must not add up to twice the guesses.
 */
export const POST = async (req: MedusaStoreRequest<StoreDeleteAccountType>, res: MedusaResponse) => {
  const authIdentityId = req.auth_context?.auth_identity_id
  const customerId = req.auth_context?.actor_id
  if (!authIdentityId || !customerId) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Unauthorized")

  if (!(await passwordChangeAttempts.allow(authIdentityId))) {
    res.status(429).json(TOO_MANY_ATTEMPTS)
    return
  }

  const { confirmation, password } = req.validatedBody
  if (!confirmationAccepted(confirmation)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Confirmation word is incorrect")
  }

  const auth = req.scope.resolve(Modules.AUTH)
  const [identity] = await auth.listProviderIdentities({ auth_identity_id: authIdentityId, provider: PROVIDER })
  if (identity) {
    if (!password) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Current password is required")
    const check = await auth.authenticate(PROVIDER, { body: { email: identity.entity_id, password } })
    if (!check.success || check.authIdentity?.id !== authIdentityId) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Current password is incorrect")
    }
  }

  // read before the deletion empties the row: an address nobody confirmed gets no mail about the account (task megerositett-cim)
  const known = await addressKnown(
    req.scope,
    await req.scope.resolve(Modules.CUSTOMER).retrieveCustomer(customerId, { select: ["id", "email", "metadata"], withDeleted: true })
  )
  const result = await deleteCustomerAccount(customerId, accountDeletionDeps(req.scope))
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER) as { info(message: string): void }
  logger.info(
    `Fiók törlése: ${customerId} (hűségpont ${result.loyaltyForfeited} megszűnt, hírlevél ${result.newsletterLeft ? "leiratkozva" : "nem volt feliratkozva"}, belépés ${result.authIdentitiesDeleted} törölve, ${result.authIdentitiesUnlinked} leválasztva, fiók-levél ${result.mailsScrubbed} ürítve, OS ${result.os})`
  )
  if (!known) {
    res.json({ deleted: true })
    return
  }
  // the mail of the deletion (Balázs's UNAS text 4): to the address read BEFORE the deletion; it never throws, the deletion stands
  const mail = await notifyCustomerDeleted(req.scope, { customer_id: customerId, email: result.email, name: (locale) => customerNameOf(result, locale), language: result.language })
  if (!mail.sent && mail.reason !== "switch_off" && mail.reason !== "mail_off")
    logger.info(`Fiók törlése: a visszaigazoló levél nem ment ki (${customerId}): ${mail.reason}`)
  res.json({ deleted: true })
}
