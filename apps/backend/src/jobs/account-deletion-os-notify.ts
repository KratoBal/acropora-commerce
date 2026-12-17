import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { scrubSentDeletionMails } from "../workflows/utils/account-deletion/mail-scrub"
import { osNotifyRetryOps, retryOsNotices } from "../workflows/utils/account-deletion/os-notify-retry"

/** The deleted accounts whose OS notice has not got through yet, every quarter hour (barracuda 76187). */
export default async function accountDeletionOsNotifyJob(container: MedusaContainer) {
  const report = await retryOsNotices(osNotifyRetryOps(container))
  // the deletion mails that went out: their address leaves the outbox (barracuda 76262, B)
  const scrubbed = await scrubSentDeletionMails(container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as never)
  if (report.sent || report.failed || scrubbed) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(
        `Fiók törlése: OS-jelzés újra ${report.sent} elküldve, ${report.failed} sikertelen (${report.pending} várt); ${scrubbed} kiment törlési levél címe ürítve`
      )
  }
}

export const config = {
  name: "account-deletion-os-notify",
  schedule: "*/15 * * * *",
}
