/** The part of the connection the move needs: one parameterised statement (the module's transaction context). */
export type MoveKnex = {
  raw(sql: string, bindings?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

/**
 * THE ORDER MOVES ONLY FROM THE STATUS THAT WAS READ, IN ONE CONDITIONAL STATEMENT (card 7b11a5c8). Measured on the test shop 2026-12-29:
 * of three pairs of confirmations sent at the same moment one pair went through twice (#1150), with two history rows, and a history row is
 * what the customer's letter is keyed by. The second of two such moves waits here for the first one's transaction, finds the status
 * changed, and changes nothing: `null`; otherwise the time of the move.
 *
 * NOT A LOCK, on purpose: the steps around it take the order's payment lock for a while each (the capture, the call-off), and a move that
 * waited for a lock after the money was taken could fail there. This one waits only for another move's own transaction.
 */
export const moveStatusFrom = async (knex: MoveKnex, id: string, from: string, to: string): Promise<Date | null> => {
  const changed = await knex.raw(
    `update order_business_status
       set status = ?, updated_at = now()
     where id = ? and status = ? and deleted_at is null
     returning extract(epoch from updated_at) * 1000 as updated_ms`,
    [to, id, from]
  )
  return changed.rows[0] ? new Date(Number(changed.rows[0].updated_ms)) : null
}
