import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../../modules/loyalty"
import { NEWSLETTER_MODULE } from "../../../modules/newsletter"
import type { AccountDeletionDeps, DeletionAuthIdentity } from "./delete-account"
import { notifyOsCustomerDeleted, osCustomerDeletedConfig } from "./os-notify"
import { scrubAccountMails } from "./mail-scrub"
import { markOsNotifiedRow } from "./os-notify-retry"

type Logger = { warn(message: string): void; info(message: string): void }

/** Who the points' ledger names, and why; the customer's own button by default. */
export type DeletionBy = { actor: string; reason: string }

/** A sign-in without an owner is left alone for an hour: a sign-up under way has none for a moment. */
export const OWNERLESS_AFTER_MS = 60 * 60 * 1000

/** The real services behind `deleteCustomerAccount` (the logic itself is tested over fakes). */
export const accountDeletionDeps = (scope: MedusaContainer, by?: DeletionBy): AccountDeletionDeps => {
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
    liveAccountAt: async (email) =>
      !!(
        await pg.raw(`SELECT id FROM customer WHERE deleted_at IS NULL AND has_account AND lower(email) = lower(?) LIMIT 1`, [email])
      ).rows?.length,
    ownerlessAuthIdentitiesOf: async (email) =>
      (
        await pg.raw(
          `SELECT DISTINCT a.id FROM auth_identity a JOIN provider_identity p ON p.auth_identity_id = a.id
            WHERE a.deleted_at IS NULL AND p.deleted_at IS NULL AND p.provider = 'emailpass' AND lower(p.entity_id) = lower(?)
              AND a.app_metadata->>'customer_id' IS NULL AND a.app_metadata->>'user_id' IS NULL AND a.created_at < ?`,
          [email, new Date(Date.now() - OWNERLESS_AFTER_MS)]
        )
      ).rows?.map((row) => row.id) ?? [],
    loyaltyBalance: (customerId) => loyalty.balanceOf(customerId),
    loyaltyForfeit: async (customerId, points, reason) => {
      const outcome = await loyalty.addEntryChecked({
        customer_id: customerId,
        kind: "adjustment",
        points,
        reason: by?.reason ?? reason,
        actor: by?.actor ?? "customer",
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
    // raw SQL: the module reaches no soft-deleted row, and its addresses went (softly) with it
    anonymizeDeleted: async (customerId, { metadata, ...row }) => {
      await pg.raw(`DELETE FROM customer_address WHERE customer_id = ?`, [customerId])
      await pg.raw(
        `UPDATE customer SET email = ?, first_name = ?, last_name = ?, phone = ?, company_name = ?, metadata = ?::jsonb, updated_at = now() WHERE id = ?`,
        [row.email, row.first_name, row.last_name, row.phone, row.company_name, JSON.stringify(metadata), customerId]
      )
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
