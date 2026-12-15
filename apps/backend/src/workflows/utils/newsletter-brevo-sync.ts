import type { MedusaContainer } from "@medusajs/framework/types"

import { NEWSLETTER_MODULE } from "../../modules/newsletter"
import {
  BrevoClient,
  type BrevoClientConfig,
  BrevoSyncError,
  brevoClientConfig,
} from "../../modules/newsletter/brevo-client"
import { BREVO_SYNC_MAX_ATTEMPTS, brevoSyncAction } from "../../modules/newsletter/brevo-sync"
import type NewsletterModuleService from "../../modules/newsletter/service"

/** How many rows one run takes; the rest wait for the next minute. */
export const BREVO_SYNC_BATCH = 50

export type BrevoSyncRun = { tried: number; sent: number; retry: number; dead: number }

export type BrevoContactClient = Pick<BrevoClient, "upsertContact" | "removeFromList">

/**
 * ONE RUN OF THE BREVO SYNC (card 33d257e5, S1). Nothing happens unless `ACROPORA_BREVO_SYNC=on` and the key and the list id are there
 * (`brevoClientConfig`): then up to `BREVO_SYNC_BATCH` due rows are claimed, and each subscriber's CURRENT state is sent
 * (`brevoSyncAction`): confirmed on the list, anything else off it. A failure keeps only its code. A row whose subscriber is gone cannot
 * be sent (its address went with it): it is marked dead at once, and the diagnostics count it.
 */
export const runNewsletterBrevoSync = async (
  container: MedusaContainer,
  env: NodeJS.ProcessEnv = process.env,
  clientFor: (config: BrevoClientConfig) => BrevoContactClient = (config) => new BrevoClient(config)
): Promise<BrevoSyncRun | null> => {
  const config = brevoClientConfig(env)
  if (!config) return null
  const newsletter = container.resolve<NewsletterModuleService>(NEWSLETTER_MODULE)
  const client = clientFor(config)
  const run: BrevoSyncRun = { tried: 0, sent: 0, retry: 0, dead: 0 }
  for (const claim of await newsletter.claimBrevoSyncs(BREVO_SYNC_BATCH)) {
    run.tried++
    const [subscriber] = (await newsletter.listNewsletterSubscribers({ id: claim.subscriber_id }, { take: 1 })) as unknown as {
      email: string
      status: string
      confirmed_at: Date | string | null
      unsubscribed_at: Date | string | null
    }[]
    if (!subscriber) {
      await newsletter.finishBrevoSyncFailed({ ...claim, attempts: BREVO_SYNC_MAX_ATTEMPTS - 1 }, "SUBSCRIBER_GONE")
      run.dead++
      continue
    }
    const action = brevoSyncAction(subscriber)
    try {
      if (action.kind === "upsert") await client.upsertContact(subscriber.email, action.unblock)
      else await client.removeFromList(subscriber.email)
      await newsletter.finishBrevoSyncSent(claim, action.kind)
      run.sent++
    } catch (error) {
      const outcome = await newsletter.finishBrevoSyncFailed(
        claim,
        error instanceof BrevoSyncError ? error.code : "BREVO_SYNC_UNEXPECTED"
      )
      if (outcome === "dead") run.dead++
      else run.retry++
    }
  }
  return run
}
