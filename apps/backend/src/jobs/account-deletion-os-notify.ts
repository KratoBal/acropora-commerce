import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { osNotifyRetryOps, retryOsNotices } from "../workflows/utils/account-deletion/os-notify-retry"

/** The deleted accounts whose OS notice has not got through yet, every quarter hour (barracuda 76187). */
export default async function accountDeletionOsNotifyJob(container: MedusaContainer) {
  const report = await retryOsNotices(osNotifyRetryOps(container))
  if (report.sent || report.failed) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(`Fiók törlése, OS-jelzés újra: ${report.sent} elküldve, ${report.failed} sikertelen (${report.pending} várt)`)
  }
}

export const config = {
  name: "account-deletion-os-notify",
  schedule: "*/15 * * * *",
}
