import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * ONE-TIME, READ-ONLY MEASURE (barracuda 74720, point 3): is there a customer in this shop whose metadata already carries a `unas_` key that the SERVER did not write? Before the customer
 * migration runs, NOBODY should: every `unas_` key on a customer today came from a client (registration was open to any key until `refuse-client-customer-metadata.ts` closed the prefix).
 * Such a record is a conflict for a human before the K7 points import, not a proof.
 *
 *   medusa exec ./src/scripts/measure-unas-customer-metadata.ts
 *
 * Writes NOTHING. Prints, under `MEASURE-RESULT`, counts and the customer IDS (never an address, a name or a value other than the `unas_identity` marker word).
 */
export default async function measureUnasCustomerMetadata({ container }: ExecArgs) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const found: { id: string; keys: string[]; identity: string | null; has_account: boolean }[] = []
  let total = 0
  for (let offset = 0; ; offset += 500) {
    const { data } = await query.graph({
      entity: "customer",
      fields: ["id", "has_account", "metadata"],
      pagination: { skip: offset, take: 500 },
    })
    const page = data as { id: string; has_account: boolean; metadata?: Record<string, unknown> | null }[]
    total += page.length
    for (const customer of page) {
      const keys = Object.keys(customer.metadata ?? {}).filter((key) => key.toLowerCase().startsWith("unas_"))
      if (keys.length === 0) continue
      const identity = customer.metadata?.unas_identity
      found.push({ id: customer.id, keys, identity: typeof identity === "string" ? identity : null, has_account: customer.has_account === true })
    }
    if (page.length < 500) break
  }
  const byIdentity: Record<string, number> = {}
  for (const item of found) byIdentity[item.identity ?? "(none)"] = (byIdentity[item.identity ?? "(none)"] ?? 0) + 1
  console.log(`MEASURE-RESULT customers ${JSON.stringify({ total, with_unas_keys: found.length, by_identity: byIdentity })}`)
  console.log(`MEASURE-RESULT with_unas_keys ${JSON.stringify(found)}`)
}
