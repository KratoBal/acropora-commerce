/** The part of the connection the discard needs: one parameterised statement (the module's transaction context). */
export type DiscardKnex = {
  raw(sql: string, bindings?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

/**
 * A STUCK MAIL THROWN AWAY, IN ONE CONDITIONAL STATEMENT (task t-20261203-elakadt-level-elvetes-commerce, acrobot 65428 after barracuda's
 * note on #930). The row is discarded only if it is still unsent and not discarded yet; the check and the write are ONE `update ... where`,
 * so a second discard cannot overwrite the first colleague (`discarded_by`), and a mail whose `sent_at` was set in the meantime is not
 * "discarded" afterwards. Returns whether a row was changed: `false` means it was not there, had gone out, was discarded before, or the job holds it
 * (the caller reads the row again to say which).
 *
 * A MAIL THE JOB HOLDS IS NOT DISCARDED (card 25590f0f, the window #932 left open): the job claims the row (`claim.ts`, `claimed_until`)
 * before it renders and sends, and clears the claim when it has written its result, so a discard that arrives while the mail is going
 * out changes nothing and the caller says "going out now". A claim that ran out (a crashed attempt) no longer holds the row.
 */
export const discardUnsentMail = async (knex: DiscardKnex, id: string, by: string, now: Date): Promise<boolean> => {
  const changed = await knex.raw(
    `update webshop_mail_outbox
       set discarded_at = ?, discarded_by = ?, next_attempt_at = null, updated_at = now()
     where id = ? and sent_at is null and discarded_at is null and deleted_at is null
       and (claimed_until is null or claimed_until <= now())
     returning id`,
    [now, by, id]
  )
  return changed.rows.length > 0
}
