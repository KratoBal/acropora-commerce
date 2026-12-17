import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { notifyPasswordChanged } from "../workflows/utils/webshop-mail/account-mails"

type CredentialsEvent = { auth_identity_id?: string; provider?: string }

/**
 * A FINISHED PASSWORD RESET MAILS THE NOTICE (card cdb171a9; the signed-in change has its own call in its route, which does not emit this). The storefront finishes
 * a reset by calling Medusa's own `/auth/customer/emailpass/update` with the reset token; that stock route emits `auth.credentials_updated` ({ auth_identity_id,
 * provider }) after it has written the new password, and nothing of ours is in its way (so there is no response hook to build, and nothing to measure about one).
 *
 * ONLY A CUSTOMER'S PASSWORD: the provider is `emailpass`, and the identity belongs to a customer (`app_metadata.customer_id`), so an admin user's reset,
 * or another provider's credentials, mail nothing. The address is the provider identity's `entity_id`; `notifyPasswordChanged` finds the ACCOUNT by it.
 * NEVER throws, never logs an address.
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
    if (typeof identity.app_metadata?.customer_id !== "string") return
    const email = identity.provider_identities?.find((entry) => entry.provider === "emailpass")?.entity_id
    if (!email) return
    await notifyPasswordChanged(container, { email, changed_at: Date.now() })
  } catch (error) {
    try {
      container
        .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
        .warn(`auth credentials event: the password notice was not prepared (${(error as Error)?.name ?? "error"})`)
    } catch {
      // no logger: nothing to say it to
    }
  }
}

export const config: SubscriberConfig = {
  event: "auth.credentials_updated",
}
