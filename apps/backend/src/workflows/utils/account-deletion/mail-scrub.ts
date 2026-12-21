import { webshopMailCollects } from "../webshop-mail-config"

/**
 * THE DELETED ACCOUNT'S ADDRESS LEAVES THE MAIL OUTBOX AND THE NOTIFICATIONS (barracuda 76262 and 76280, acrobot 76264 and 76282): the
 * outbox keeps every row with its `to` and `facts`, and Medusa's `notification` table every sent mail with its `to` and `data`, for good
 * (there is no retention rule, and none is added: the order mails stay with the order, 8 years). For a deleted account:
 *
 *   A) at the deletion, the account's own mails (`resource_id` = the customer: the registration, the data change, the password ones, the
 *      Google ones, the old shop's closing): `to` and `facts` emptied, an unsent one discarded first (it never goes to an account that no
 *      longer exists), a row a sender holds right now left to it; and their notification rows emptied.
 *   B) the quarter-hour job, for every deleted account (`metadata.account_deleted_at` on a soft-deleted customer): the same for what A could
 *      not take yet: the deletion mail itself once it went out (it must reach the address first), and a row that was held at the deletion
 *      (barracuda 76280, 1); and their notification rows (the deletion mail's is made when it is sent).
 *
 * The order mails (`resource_id` an order id) are not touched, in either table.
 */
type Pg = { raw(sql: string, bindings: unknown[]): Promise<{ rows?: unknown[]; rowCount?: number }> }

export const DELETION_MAIL_TEMPLATE = "customer-deleted"

/** the deleted accounts: soft-deleted customers marked by the account deletion (not every soft-deleted row is one) */
// (`->> ... is not null`, not the `?` operator: a bare `?` is a binding to knex)
const DELETED_ACCOUNTS = `select id from customer where deleted_at is not null and metadata->>'account_deleted_at' is not null`

const EMPTY_OUTBOX = `update webshop_mail_outbox
        set "to" = '', facts = '{}'::jsonb,
            discarded_at = case when sent_at is null and discarded_at is null then ? else discarded_at end,
            discarded_by = case when sent_at is null and discarded_at is null then 'account_deleted' else discarded_by end,
            next_attempt_at = case when sent_at is null then null else next_attempt_at end,
            updated_at = now()
      where deleted_at is null
        and ("to" <> '' or facts <> '{}'::jsonb)
        and (claimed_until is null or claimed_until <= now())
        -- the deletion mail waits for its own sending: it must reach the address first
        and not (template = ? and sent_at is null and discarded_at is null)`

const EMPTY_NOTIFICATIONS = `update notification set "to" = '', data = null, provider_data = null, updated_at = now()
      where deleted_at is null and ("to" <> '' or data is not null or provider_data is not null)`

/** A: one account's own mails and notifications, at the deletion. Returns the outbox rows changed. */
// a collecting test shop's copies of the account's mails (task teszt-levelgyujto-commerce): deleted, they are only test copies. The
// table exists on a collecting shop only, so the statement runs only there. ON PURPOSE the same line as the notification scrub above:
// the account's own mails go, its ORDERS' collected mails stay (resource_id = the order) until the 30-day retention (barracuda 76858).
const DELETE_COLLECTED = `delete from test_mail where deleted_at is null`

export const scrubAccountMails = async (
  pg: Pg,
  customerId: string,
  now: Date,
  env: NodeJS.ProcessEnv = process.env
): Promise<number> => {
  const outbox = await pg.raw(`${EMPTY_OUTBOX} and resource_id = ? returning id`, [now, DELETION_MAIL_TEMPLATE, customerId])
  await pg.raw(`${EMPTY_NOTIFICATIONS} and resource_id = ?`, [customerId])
  if (webshopMailCollects(env)) await pg.raw(`${DELETE_COLLECTED} and resource_id = ?`, [customerId])
  return outbox.rows?.length ?? 0
}

/** B: every deleted account's rows that A could not take yet. Returns the outbox rows and the notifications changed. */
export const scrubDeletedAccountsMails = async (
  pg: Pg,
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): Promise<{ outbox: number; notifications: number }> => {
  const outbox = await pg.raw(`${EMPTY_OUTBOX} and resource_id in (${DELETED_ACCOUNTS}) returning id`, [now, DELETION_MAIL_TEMPLATE])
  const notifications = await pg.raw(`${EMPTY_NOTIFICATIONS} and resource_id in (${DELETED_ACCOUNTS}) returning id`, [])
  if (webshopMailCollects(env)) await pg.raw(`${DELETE_COLLECTED} and resource_id in (${DELETED_ACCOUNTS})`, [])
  return { outbox: outbox.rows?.length ?? 0, notifications: notifications.rows?.length ?? 0 }
}
