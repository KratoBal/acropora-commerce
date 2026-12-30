import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../../modules/loyalty"
import { NEWSLETTER_MODULE } from "../../../modules/newsletter"
import type { AccountDeletionDeps, DeletionAuthIdentity } from "./delete-account"
import { notifyOsCustomerDeleted, osCustomerDeletedConfig } from "./os-notify"
import { scrubAccountMails } from "./mail-scrub"
import { markOsNotifiedRow } from "./os-notify-retry"

type Logger = { warn(message: string): void; info(message: string): void }

/** The real services behind `deleteCustomerAccount` (the logic itself is tested over fakes). */
export const accountDeletionDeps = (scope: MedusaContainer): AccountDeletionDeps => {
  const customers = scope.resolve(Modules.CUSTOMER)
  const auth = scope.resolve(Modules.AUTH)
  const loyalty = scope.resolve(LOYALTY_MODULE) as {
    balanceOf(customerId: string): Promise<number>
    addEntryChecked(input: {
      customer_id: string
      kind: "adjustment"
      points: number
      reason: string
      actor: string
    }): Promise<{ status: "ok" } | { status: "overdraw"; balance: number }>
  }
  const newsletter = scope.resolve(NEWSLETTER_MODULE) as {
    unsubscribeByEmail(email: string, now: Date): Promise<boolean>
  }
  const pg = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as {
    raw(sql: string, bindings: unknown[]): Promise<{ rows?: DeletionAuthIdentity[] }>
  }
  const logger = scope.resolve(ContainerRegistrationKeys.LOGGER) as Logger
  return {
    customer: async (id) => {
      // the soft-deleted ones too: a repeat after a failure on the way (barracuda 76187)
      const [row] = await customers.listCustomers({ id }, { relations: ["addresses"], take: 1, withDeleted: true })
      return row
        ? {
            id: row.id,
            deleted: !!(row as { deleted_at?: unknown }).deleted_at,
            email: row.email ?? null,
            first_name: row.first_name ?? null,
            last_name: row.last_name ?? null,
            metadata: (row.metadata as Record<string, unknown> | null | undefined) ?? null,
            addresses: (row.addresses ?? []).map((address) => ({ id: address.id })),
          }
        : null
    },
    // the auth module filters no JSON field: every identity tied to the customer, by its `app_metadata` (a Google and a password one may both be)
    authIdentitiesOf: async (customerId) =>
      (
        await pg.raw(
          `SELECT id, app_metadata FROM auth_identity WHERE deleted_at IS NULL AND app_metadata->>'customer_id' = ?`,
          [customerId]
        )
      ).rows ?? [],
    updateAuthIdentity: async (id, appMetadata) => {
      await auth.updateAuthIdentities({ id, app_metadata: appMetadata })
    },
    deleteAuthIdentities: async (ids) => {
      await auth.deleteAuthIdentities(ids)
    },
    loyaltyBalance: (customerId) => loyalty.balanceOf(customerId),
    loyaltyForfeit: async (customerId, points, reason) => {
      const outcome = await loyalty.addEntryChecked({
        customer_id: customerId,
        kind: "adjustment",
        points,
        reason,
        actor: "customer",
      })
      // the balance moved between the read and the debit (a checkout in another tab): the debit is refused, never overdrawn; the next try reads again
      if (outcome.status !== "ok")
        throw new MedusaError(MedusaError.Types.CONFLICT, "A hűségpont-egyenleg közben megváltozott; próbáld újra a törlést.")
    },
    unsubscribeNewsletter: (email, now) => newsletter.unsubscribeByEmail(email, now),
    deleteAddresses: async (ids) => {
      await customers.deleteCustomerAddresses(ids)
    },
    anonymize: async (customerId, data) => {
      const { metadata, ...row } = data
      await customers.updateCustomers(customerId, row)
      // Medusa merges a written metadata into the stored one key by key, so every earlier key would stay: the whole value is replaced instead
      await pg.raw(`UPDATE customer SET metadata = ?::jsonb WHERE id = ?`, [JSON.stringify(metadata), customerId])
    },
    softDelete: async (customerId) => {
      await customers.softDeleteCustomers([customerId])
    },
    // raw SQL: the module's update does not reach a soft-deleted row
    markOsNotified: (customerId, now) => markOsNotifiedRow(pg as never, customerId, now),
    scrubAccountMails: (customerId, now) => scrubAccountMails(pg as never, customerId, now),
    notifyOs: async (customerId) => {
      const outcome = await notifyOsCustomerDeleted(customerId, osCustomerDeletedConfig())
      if (outcome.result === "failed")
        logger.warn(
          `Fiók törlése: az OS-t nem sikerült értesíteni (${customerId}): ${outcome.message ?? "ismeretlen hiba"}. A törlés megtörtént; az account-deletion-os-notify kör újraküldi.`
        )
      return outcome.result
    },
  }
}
