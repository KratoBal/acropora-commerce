import { z } from "@medusajs/framework/zod"

/**
 * `email` is the address the caller believes the account has: the deletion cannot be taken back, so a wrong id must not pass. `actor` is the
 * caller's own id of the staff member; it stays in the points' ledger for good, so it is never an address (no `@` in the pattern).
 */
export const AdminDeleteCustomerAccount = z
  .object({
    email: z.string().trim().min(1).max(320),
    actor: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "actor must be an internal id"),
  })
  .strict()

export type AdminDeleteCustomerAccountType = z.infer<typeof AdminDeleteCustomerAccount>
