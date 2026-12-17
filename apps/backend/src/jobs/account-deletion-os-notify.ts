import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { scrubDeletedAccountsMails } from "../workflows/utils/account-deletion/mail-scrub"
import { osNotifyRetryOps, retryOsNotices } from "../workflows/utils/account-deletion/os-notify-retry"

/** The deleted accounts whose OS notice has not got through yet, every quarter hour (barracuda 76187). */
export default async function accountDeletionOsNotifyJob(container: MedusaContainer) {
  const report = await retryOsNotices(osNotifyRetryOps(container))
  // what the deletion could not empty yet: the deletion mail once it went out, a row held at the moment, the notifications (barracuda 76262, 76280)
  const scrubbed = await scrubDeletedAccountsMails(container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as never)
  if (report.sent || report.failed || scrubbed.outbox || scrubbed.notifications) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(
        `Fiók törlése: OS-jelzés újra ${report.sent} elküldve, ${report.failed} sikertelen (${report.pending} várt); törölt fiókok levelei ürítve: ${scrubbed.outbox} kimenő sor, ${scrubbed.notifications} értesítés`
      )
  }
}

export const config = {
  name: "account-deletion-os-notify",
  schedule: "*/15 * * * *",
}
