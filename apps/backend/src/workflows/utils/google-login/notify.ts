import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * THE NOTICE TO THE CUSTOMER THAT A GOOGLE SIGN-IN WAS TIED TO HIS ACCOUNT (acrobot 2026-12-14 08:01 UTC: it also says how a new password comes when the old, unverified one was removed).
 *
 * THIS SLICE ONLY RECORDS THAT A NOTICE IS DUE (a log line without the address): the mail's text lives in the OS (the shop sends, the OS renders; `WEBSHOP_GOOGLE_LINKED`), so the template and the send are the
 * next slice, and Google sign-in stays OFF in every environment until it has landed (no Google keys, no feature). NEVER throws.
 */
export const notifyGoogleLinked = async (
  container: MedusaContainer,
  input: { customer_id: string; password_removed: boolean }
): Promise<void> => {
  try {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    logger.info(
      `google sign-in tied to customer ${input.customer_id}: notice due (password removed: ${input.password_removed})`
    )
  } catch {
    // a log that cannot be written does not undo the sign-in
  }
}

/**
 * THE CONFIRMATION LINK TO THE ADDRESS ITSELF (for a Google address the shop cannot take as proof of a mailbox). THIS SLICE SENDS NOTHING (the mail's text is the OS's, slice 3): it answers `false`, which the route reports as
 * `confirmation_unavailable`, so the storefront says honestly that no mail is coming and sends the visitor to the password sign-in. NEVER throws, and the token is not logged.
 */
export const notifyGoogleLinkConfirmation = async (
  container: MedusaContainer,
  input: { customer_id: string; email: string; name: string | null; token: string }
): Promise<boolean> => {
  try {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    logger.info(
      `google sign-in for customer ${input.customer_id}: a confirmation mail is due, none can go yet`
    )
  } catch {
    // a log that cannot be written changes nothing
  }
  return false
}
