import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { notifyOsCustomerDeleted, osCustomerDeletedConfig } from "./os-notify"

/**
 * THE OS NOTICES THAT DID NOT GET THROUGH (barracuda 76187, 2): a deleted account whose row still says `metadata.os_notified: false` (the OS was
 * down, or not configured yet) is sent again, oldest first, until the OS has it. Without the settings nothing is sent and nothing is marked, so
 * the notices wait for the configuration instead of being lost.
 */
export type OsNotifyRetryOps = {
  pending(limit: number): Promise<string[]>
  notify(customerId: string): Promise<"sent" | "skipped" | "failed">
  mark(customerId: string, now: Date): Promise<void>
}

export const retryOsNotices = async (
  ops: OsNotifyRetryOps,
  now: Date = new Date(),
  limit = 50
): Promise<{ pending: number; sent: number; failed: number; skipped: number }> => {
  const ids = await ops.pending(limit)
  const report = { pending: ids.length, sent: 0, failed: 0, skipped: 0 }
  for (const id of ids) {
    const result = await ops.notify(id)
    if (result === "sent") {
      await ops.mark(id, now)
      report.sent += 1
    } else if (result === "failed") report.failed += 1
    else report.skipped += 1
  }
  return report
}

type Pg = { raw(sql: string, bindings: unknown[]): Promise<{ rows?: { id: string }[] }> }

/** `metadata.os_notified: true` on the row; raw SQL, because the module's update does not reach a soft-deleted row. */
export const markOsNotifiedRow = async (pg: Pg, customerId: string, now: Date): Promise<void> => {
  await pg.raw(
    `UPDATE customer SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('os_notified', true, 'os_notified_at', ?::text) WHERE id = ?`,
    [now.toISOString(), customerId]
  )
}

export const osNotifyRetryOps = (scope: MedusaContainer): OsNotifyRetryOps => {
  const pg = scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as Pg
  return {
    pending: async (limit) =>
      (
        (
          await pg.raw(
            `SELECT id FROM customer WHERE deleted_at IS NOT NULL AND metadata->>'os_notified' = 'false' ORDER BY deleted_at LIMIT ?`,
            [limit]
          )
        ).rows ?? []
      ).map((row) => row.id),
    notify: async (customerId) => (await notifyOsCustomerDeleted(customerId, osCustomerDeletedConfig())).result,
    mark: (customerId, now) => markOsNotifiedRow(pg, customerId, now),
  }
}
