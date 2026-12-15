import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { runNewsletterBrevoSync } from "../workflows/utils/newsletter-brevo-sync"

/**
 * THE NEWSLETTER'S BREVO COPY, EVERY MINUTE (card 33d257e5, S1): the subscribers that changed are sent to Brevo with their current
 * state. With `ACROPORA_BREVO_SYNC` not `on`, or without the key or the list id, it does nothing.
 */
export default async function newsletterBrevoSyncJob(container: MedusaContainer) {
  const run = await runNewsletterBrevoSync(container)
  if (run?.tried) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .info(`Newsletter Brevo sync: tried ${run.tried}, sent ${run.sent}, retry ${run.retry}, dead ${run.dead}`)
  }
}

export const config = {
  name: "newsletter-brevo-sync",
  schedule: "* * * * *",
}
