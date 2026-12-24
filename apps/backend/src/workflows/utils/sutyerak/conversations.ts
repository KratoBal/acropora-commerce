import { generateEntityId } from "@medusajs/framework/utils"

/**
 * THE STORED CONVERSATIONS OF A SIGNED-IN CUSTOMER (`modules/sutyerak-conversation`). Every statement names the customer, and the customer comes from the session: another
 * one's conversation reads as none.
 *
 * NOTHING IS WRITTEN FOR A DELETED ACCOUNT. An answer takes seconds, and the account can go meanwhile. The write locks the customer's row while it lives, and the deletion
 * soft-deletes that row BEFORE it empties the conversations, so a write is either emptied after it or refused.
 */
export type Pg = { raw(sql: string, bindings: unknown[]): Promise<{ rows?: unknown[] }> }

export type Turn = { question: string; answer: string }
export type StoredTurn = Turn & { at: string }

const TITLE_MAX = 200
export const CONVERSATIONS_SHOWN = 20

const OWNER = `with owner as (select id from customer where id = ? and deleted_at is null for share)`

/** The turn goes to the end of the conversation, or opens a new one. The conversation's id; null when the account is gone. */
export const saveTurn = async (
  pg: Pg,
  customerId: string,
  conversationId: string | undefined,
  { question, answer }: Turn,
  now: Date = new Date()
): Promise<string | null> => {
  const turns = JSON.stringify([{ question, answer, at: now.toISOString() } satisfies StoredTurn])
  const written = async (sql: string, bindings: unknown[]) =>
    ((await pg.raw(`${OWNER} ${sql}`, [customerId, ...bindings])).rows as { id: string }[] | undefined)?.[0]?.id ?? null
  const appended =
    conversationId &&
    (await written(
      `update sutyerak_conversation set turns = turns || ?::jsonb, questions = questions + 1, last_at = ?, updated_at = now()
        where id = ? and deleted_at is null and customer_id in (select id from owner) returning id`,
      [turns, now, conversationId]
    ))
  return (
    appended ||
    (await written(
      `insert into sutyerak_conversation (id, customer_id, title, turns, questions, last_at)
        select ?, owner.id, ?, ?::jsonb, 1, ? from owner returning id`,
      [generateEntityId("", "sutcon"), question.slice(0, TITLE_MAX), turns, now]
    ))
  )
}

export type ConversationRow = { id: string; title: string; last_at: Date | string }

export const conversationsOf = async (pg: Pg, customerId: string): Promise<ConversationRow[]> =>
  ((
    await pg.raw(
      `select id, title, last_at from sutyerak_conversation where customer_id = ? and deleted_at is null and title <> '' order by last_at desc, id desc limit ?`,
      [customerId, CONVERSATIONS_SHOWN]
    )
  ).rows ?? []) as ConversationRow[]

export const turnsOf = async (pg: Pg, customerId: string, conversationId: string): Promise<StoredTurn[] | null> => {
  const { rows } = await pg.raw(`select turns from sutyerak_conversation where id = ? and customer_id = ? and deleted_at is null and title <> ''`, [
    conversationId,
    customerId,
  ])
  return (rows as { turns: StoredTurn[] }[] | undefined)?.[0]?.turns ?? null
}

/** The account is deleted: the words go, the count stays. How many conversations were emptied. */
export const emptyConversations = async (pg: Pg, customerId: string): Promise<number> =>
  (
    await pg.raw(`update sutyerak_conversation set title = '', turns = '[]'::jsonb, updated_at = now() where customer_id = ? and title <> '' returning id`, [
      customerId,
    ])
  ).rows?.length ?? 0
