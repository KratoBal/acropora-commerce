import { createHash, timingSafeEqual } from "node:crypto"

import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { NEWSLETTER_MODULE } from "../../modules/newsletter"
import { BrevoClient, type BrevoClientConfig, brevoClientConfig } from "../../modules/newsletter/brevo-client"
import type NewsletterModuleService from "../../modules/newsletter/service"

/**
 * A LEAVING THAT CAME THROUGH BREVO (card 33d257e5, S2). A Brevo campaign carries Brevo's own leaving link; whoever leaves there must be
 * `unsubscribed` in the shop too, or the next sync would put them back on the list. Barracuda's conditions (73993, 6-10):
 *
 *   - THE CALL IS ONLY A HINT. Its content is not trusted: the address is looked up in the shop, and the leaving is recorded only if
 *     BREVO ITSELF says so, read back with our key (`contactState`): Brevo blocks the address, or (when our copy did put it on the list)
 *     the address is no longer on it. A forged call can at most make us ask Brevo; it cannot take anyone off the list, so a mass forged
 *     leaving, which could not be undone without each person's new double opt-in, is not possible this way.
 *   - THE SECRET comes in a header (`Authorization: Bearer ...` or `x-acropora-webhook-secret`), never in the URL (an URL lands in proxy
 *     logs), and is compared in constant time. Without `BREVO_WEBHOOK_SECRET` (at least 32 characters) the endpoint is off (404).
 *   - ONLY A LEAVING: the call can never sign anyone up or confirm anyone.
 *   - AN UNKNOWN OR NOT CONFIRMED ADDRESS is a no-op with 200 and no log line (nothing tells which addresses exist).
 *   - A SURGE STOPS IT: more Brevo leavings in the last hour than `brevoWebhookSurgeLimit` (5 % of the confirmed, at least 5) are not
 *     recorded, a warning is logged and the answer is 503 (barracuda on #1089): Brevo tries the call again later instead of taking a
 *     200 as done, so a real leaving held back by the stop is not lost, and the newsletter diagnostics show the stop
 *     (`brevo_webhook.stopped`). A call retried after the stop is idempotent: what it already recorded is a no-op the second time.
 *
 * NOT MEASURED (the plan's [NEM MÉRT]): the payload's exact shape and whether Brevo's webhook can send a bearer token or a custom header.
 * The parser takes `{ event, email }` and an array of them; the first live call on the test shop measures it.
 *
 * A HARD BOUNCE THAT BREVO DOES NOT BLOCK, and that stays on the list, is not recorded: Brevo does not mail a hard-bounced address
 * anyway, and a leaving recorded on a guess cannot be taken back without the person's new double opt-in.
 */

export type BrevoWebhookAnswer = { status: 200 | 401 | 404 | 503; body: Record<string, unknown> }

/** The Brevo leavings of the last hour against the stop's limit: the webhook and the diagnostics read the same numbers. */
export const brevoWebhookSurge = async (
  newsletter: Pick<NewsletterModuleService, "listAndCountNewsletterSubscribers">,
  now: Date
): Promise<{ leftLastHour: number; limit: number; stopped: boolean }> => {
  const since = new Date(now.getTime() - 60 * 60 * 1000)
  const [, leftLastHour] = await newsletter.listAndCountNewsletterSubscribers(
    { unsubscribed_via: "brevo", unsubscribed_at: { $gte: since } },
    { take: 1 }
  )
  const [, confirmed] = await newsletter.listAndCountNewsletterSubscribers({ status: "confirmed" }, { take: 1 })
  const limit = brevoWebhookSurgeLimit(confirmed)
  return { leftLastHour, limit, stopped: leftLastHour >= limit }
}

/**
 * The events that can mean a leaving, in the spellings Brevo's transactional and marketing webhooks use (not measured which one comes).
 * Anything else is acknowledged and ignored. A list removal or a deleted contact is NOT here: that can be a hand step in Brevo, not the
 * person's own leaving. The event only decides whether to ask Brevo; what is recorded follows Brevo's answer.
 */
export const BREVO_LEAVING_EVENTS = ["unsubscribed", "unsubscribe", "hard_bounce", "hardBounce", "spam"] as const

const SECRET_MIN_LENGTH = 32

const digest = (value: string) => createHash("sha256").update(value).digest()

/** The secret the call carries, compared in constant time (both sides hashed, so the length does not leak either). */
export const brevoWebhookAuthorized = (headers: Record<string, unknown>, secret: string): boolean => {
  const bearer = typeof headers.authorization === "string" ? headers.authorization.replace(/^Bearer\s+/i, "") : ""
  const custom = typeof headers["x-acropora-webhook-secret"] === "string" ? headers["x-acropora-webhook-secret"] : ""
  const given = bearer || custom
  return !!given && timingSafeEqual(digest(given), digest(secret))
}

/** At most this many Brevo leavings an hour are recorded: 5 % of the confirmed subscribers, at least 5. */
export const brevoWebhookSurgeLimit = (confirmed: number): number => Math.max(5, Math.ceil(confirmed * 0.05))

/** The addresses a leaving event names, lowercased; any other shape gives nothing. */
export const brevoWebhookLeavings = (body: unknown): string[] => {
  const events = Array.isArray(body) ? body : [body]
  const out: string[] = []
  for (const event of events) {
    if (!event || typeof event !== "object") continue
    const { event: kind, email } = event as { event?: unknown; email?: unknown }
    if (typeof kind !== "string" || !(BREVO_LEAVING_EVENTS as readonly string[]).includes(kind)) continue
    if (typeof email !== "string" || !email.includes("@") || email.length > 320) continue
    out.push(email.trim().toLowerCase())
  }
  return [...new Set(out)].slice(0, 50)
}

export type BrevoContactReader = Pick<BrevoClient, "contactState">

export const handleBrevoNewsletterWebhook = async (
  container: MedusaContainer,
  headers: Record<string, unknown>,
  body: unknown,
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date(),
  clientFor: (config: BrevoClientConfig) => BrevoContactReader = (config) => new BrevoClient(config)
): Promise<BrevoWebhookAnswer> => {
  const secret = (env.BREVO_WEBHOOK_SECRET ?? "").trim()
  if (secret.length < SECRET_MIN_LENGTH) return { status: 404, body: { message: "Not Found" } }
  if (!brevoWebhookAuthorized(headers, secret)) return { status: 401, body: { message: "Unauthorized" } }
  const config = brevoClientConfig(env)
  // without the sync's key nothing can be checked against Brevo, so nothing is recorded; Brevo keeps the event and the next try may land
  if (!config) return { status: 503, body: { message: "Not ready" } }

  const newsletter = container.resolve<NewsletterModuleService>(NEWSLETTER_MODULE)
  const client = clientFor(config)
  let recorded = 0
  for (const email of brevoWebhookLeavings(body)) {
    const [subscriber] = (await newsletter.listNewsletterSubscribers({ email }, { take: 1 })) as unknown as {
      id: string
      status: string
    }[]
    if (!subscriber || subscriber.status !== "confirmed") continue

    const surge = await brevoWebhookSurge(newsletter, now)
    if (surge.stopped) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(`Brevo newsletter webhook: ${surge.leftLastHour} leavings in the last hour, more are not recorded until someone looks`)
      return { status: 503, body: { message: "Stopped", recorded } }
    }

    // the check against Brevo itself: a failure here answers 503, so Brevo tries again later and nothing is recorded on a guess
    let state: { exists: boolean; onList: boolean; blocked: boolean }
    try {
      state = await client.contactState(email)
    } catch {
      return { status: 503, body: { message: "Brevo unreachable" } }
    }
    const [sync] = (await newsletter.listNewsletterBrevoSyncs({ subscriber_id: subscriber.id }, { take: 1 })) as unknown as {
      dirty_at: Date | string | null
      synced_action: string | null
    }[]
    // "not on the list" counts only when our copy did put it there and has nothing newer to send
    const ourCopyOnList = !!sync && sync.dirty_at === null && sync.synced_action === "upsert"
    const left = state.blocked || (state.exists && ourCopyOnList && !state.onList)
    if (left && (await newsletter.unsubscribeViaBrevo(subscriber.id, now))) recorded++
  }
  return { status: 200, body: { received: true, recorded } }
}
