/**
 * THE DELETED ACCOUNT'S ADDRESS LEAVES THE MAIL OUTBOX (barracuda 76262, acrobot 76264): the outbox keeps every row with its `to` and `facts`
 * for good (there is no retention rule, and none is added: the order mails stay with the order, 8 years). For a deleted account two kinds
 * of row held the real address anyway:
 *
 *   A) the account's own mails, keyed by the customer id (`resource_id`: the registration, the data change, the password ones, the Google
 *      ones, the old shop's closing): at the deletion `to` and `facts` are emptied; one not sent yet is discarded first, so it never goes
 *      to an account that no longer exists. A row a sender holds right now (`claimed_until` in the future) is left to it.
 *   B) the deletion mail itself (`customer-deleted`): it must reach the address, so it is emptied only once it went out (or was discarded),
 *      by the quarter-hour job.
 *
 * The order mails (`resource_id` an order id) are not touched.
 */
type Pg = { raw(sql: string, bindings: unknown[]): Promise<{ rows?: unknown[]; rowCount?: number }> }

export const DELETION_MAIL_TEMPLATE = "customer-deleted"

/** A: the account's own mails, at the deletion. Returns the rows changed. */
export const scrubAccountMails = async (pg: Pg, customerId: string, now: Date): Promise<number> => {
  const result = await pg.raw(
    `update webshop_mail_outbox
        set "to" = '', facts = '{}'::jsonb,
            discarded_at = case when sent_at is null and discarded_at is null then ? else discarded_at end,
            discarded_by = case when sent_at is null and discarded_at is null then 'account_deleted' else discarded_by end,
            next_attempt_at = case when sent_at is null then null else next_attempt_at end,
            updated_at = now()
      where resource_id = ? and template <> ? and deleted_at is null
        and ("to" <> '' or facts <> '{}'::jsonb)
        and (claimed_until is null or claimed_until <= now())
      returning id`,
    [now, customerId, DELETION_MAIL_TEMPLATE]
  )
  return result.rows?.length ?? 0
}

/** B: the deletion mails that went out or were discarded. Returns the rows changed. */
export const scrubSentDeletionMails = async (pg: Pg): Promise<number> => {
  const result = await pg.raw(
    `update webshop_mail_outbox
        set "to" = '', facts = '{}'::jsonb, updated_at = now()
      where template = ? and deleted_at is null and (sent_at is not null or discarded_at is not null)
        and ("to" <> '' or facts <> '{}'::jsonb)
      returning id`,
    [DELETION_MAIL_TEMPLATE]
  )
  return result.rows?.length ?? 0
}
