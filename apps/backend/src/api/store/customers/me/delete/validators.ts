import { z } from "@medusajs/framework/zod"

// The confirmation word is always asked (the intent); the password only when the account signs in with one (the route decides).
export const StoreDeleteAccount = z
  .object({
    confirmation: z.string().max(40),
    password: z.string().max(500).optional(),
  })
  .strict()

export type StoreDeleteAccountType = z.infer<typeof StoreDeleteAccount>
