import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { confirmAddress } from "../workflows/utils/customer-address/settle-address"
import { loadAccountByEmail, notifyPasswordChanged } from "../workflows/utils/webshop-mail/account-mails"
import { lastPasswordResetLanguage } from "../workflows/utils/webshop-mail/password-reset-mail"

type CredentialsEvent = { auth_identity_id?: string; provider?: string }

/**
 * A FINISHED PASSWORD RESET MAILS THE NOTICE (card cdb171a9; the signed-in change has its own call in its route, which does not emit this). The storefront finishes
 * a reset by calling Medusa's own `/auth/customer/emailpass/update` with the reset token; that stock route emits `auth.credentials_updated` ({ auth_identity_id,
 * provider }) after it has written the new password, and nothing of ours is in its way (so there is no response hook to build, and nothing to measure about one).
 *
 * ONLY A CUSTOMER'S PASSWORD: the provider is `emailpass`, and the identity belongs to a customer (`app_metadata.customer_id`), so an admin user's reset,
 * or another provider's credentials, mail nothing. The address is the provider identity's `entity_id`; `notifyPasswordChanged` finds the ACCOUNT by it.
 * It speaks the language the reset was asked for in.
 * NEVER throws, never logs an address.
 *
 * AND IT CONFIRMS THE ADDRESS (task megerositett-cim), before the notice: the reset's token went out by mail, so whoever finished it reads the
 * mailbox. The password that stood before is gone, and with it (refuse-stale-sign-in.ts) every sign-in made with it; what an unconfirmed
 * account's opener had typed into it is removed first (`takesOver`, settle-address.ts). A confirmation that fails is logged and leaves the account
 * unconfirmed: the reset can be done again.
 */
export default async function authCredentialsUpdatedMail({ event, container }: SubscriberArgs<CredentialsEvent>) {
  const { auth_identity_id: identityId, provider } = event.data ?? {}
  if (!identityId || provider !== "emailpass") return
  try {
    const auth = container.resolve<{
      retrieveAuthIdentity: (
        id: string,
        config: { relations: string[] }
      ) => Promise<{
        app_metadata?: Record<string, unknown> | null
        provider_identities?: { provider?: string | null; entity_id?: string | null }[] | null
      }>
    }>(Modules.AUTH)
    const identity = await auth.retrieveAuthIdentity(identityId, { relations: ["provider_identities"] })
    const customerId = identity.app_metadata?.customer_id
    if (typeof customerId !== "string") return
    const email = identity.provider_identities?.find((entry) => entry.provider === "emailpass")?.entity_id
    if (!email) return
    // the mail went to the identity's address: it confirms the account's only when the two are one
    const account = await loadAccountByEmail(container, email)
    if (account?.id === customerId) await confirmAddress(container, customerId, { takesOver: true })
    await notifyPasswordChanged(container, { email, changed_at: Date.now(), language: await lastPasswordResetLanguage(container, customerId) })
  } catch (error) {
    try {
      container
        .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
        .warn(`auth credentials event: the address was not confirmed or the password notice was not prepared (${(error as Error)?.name ?? "error"})`)
    } catch {
      // no logger: nothing to say it to
    }
  }
}

export const config: SubscriberConfig = {
  event: "auth.credentials_updated",
}
