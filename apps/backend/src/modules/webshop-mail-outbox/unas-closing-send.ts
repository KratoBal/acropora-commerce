import { randomBytes } from "node:crypto"

import type { DiscardKnex } from "./discard"

/**
 * THE CLOSING MAIL'S RESERVATION, IN ONE STATEMENT EACH (barracuda 74868). The unique key decides: of two runs reserving one customer at
 * once, exactly one gets the row, the other gets `false` and sends nothing. The id is made here, in the model's `ucsend_` form.
 */
const newId = () => `ucsend_${randomBytes(13).toString("hex").toUpperCase()}`

export const reserveUnasClosingSend = async (knex: DiscardKnex, key: string): Promise<boolean> => {
  const inserted = await knex.raw(
    `insert into unas_closing_send (id, key, state) values (?, ?, 'sending')
     on conflict (key) where deleted_at is null do nothing
     returning id`,
    [newId(), key]
  )
  return inserted.rows.length > 0
}

/** Only the run's own reservation (`sending`) moves on: a row another state already holds is not overwritten. */
export const settleUnasClosingSend = async (
  knex: DiscardKnex,
  key: string,
  outcome: "sent" | "uncertain" | "released"
): Promise<boolean> => {
  const done =
    outcome === "released"
      ? await knex.raw(
          `delete from unas_closing_send where key = ? and state = 'sending' and deleted_at is null returning id`,
          [key]
        )
      : await knex.raw(
          `update unas_closing_send set state = ?, sent_at = case when ? = 'sent' then now() else null end, updated_at = now()
            where key = ? and state = 'sending' and deleted_at is null returning id`,
          [outcome, outcome, key]
        )
  return done.rows.length > 0
}

/** Each key's state: the plan's counts. A `sending` row a run left behind is as unknown as an `uncertain` one. */
export const unasClosingStates = async (knex: DiscardKnex): Promise<Map<string, string>> => {
  const found = await knex.raw(`select key, state from unas_closing_send where deleted_at is null`)
  return new Map(found.rows.map((r) => [String(r.key), String(r.state)]))
}
