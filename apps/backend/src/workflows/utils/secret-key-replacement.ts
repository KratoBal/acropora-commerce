import { generateEntityId } from "@medusajs/framework/utils"
import type { Knex } from "@medusajs/framework/mikro-orm/knex"

/** A secret API key as Medusa stores one: never the key itself. */
export type StoredSecretKey = { redacted: string; salt: string; token: string }

const STORED = /^(sk_[0-9a-f]{3}\*{3}[0-9a-f]{3}):([0-9a-f]{32}):([0-9a-f]{128})$/

/**
 * SECRET_KEY_NEXT, `redacted:salt:hash`. `null`: nothing is asked. A value that cannot be read throws, without repeating it (it may be a key
 * pasted by mistake): whoever set it believes the old keys are dead, so the shop must not open with them alive.
 */
export function nextSecretKeyOf(env: NodeJS.ProcessEnv): StoredSecretKey | null {
  const given = env.SECRET_KEY_NEXT?.trim()
  if (!given) return null
  const parts = STORED.exec(given)
  if (!parts) throw new Error("SECRET_KEY_NEXT is not redacted:salt:hash")
  return { redacted: parts[1], salt: parts[2], token: parts[3] }
}

/**
 * The first time this key is seen, in one transaction: EVERY living secret key is revoked, whoever made it and whenever, and this one takes their
 * place. The publishable keys of the storefront are not touched. At a later start the key is known (also when it was revoked or deleted since),
 * and nothing happens: a key made after it stays.
 */
export async function replaceSecretKeys(knex: Knex, next: StoredSecretKey, now: Date): Promise<{ revoked: number } | null> {
  return knex.transaction(async (trx) => {
    if (await trx("api_key").where({ token: next.token }).first("id")) return null
    const revoked = await trx("api_key")
      .where({ type: "secret" })
      .whereNull("deleted_at")
      .andWhere((q) => q.whereNull("revoked_at").orWhere("revoked_at", ">", now))
      .update({ revoked_at: now, revoked_by: "secret-key-replacement", updated_at: now })
    await trx("api_key").insert({
      id: generateEntityId(undefined, "apk"),
      ...next,
      title: `Acropora OS ${now.toISOString().slice(0, 16)}Z`,
      type: "secret",
      created_by: "secret-key-replacement",
      created_at: now,
      updated_at: now,
    })
    return { revoked }
  })
}
