import { z } from "@medusajs/framework/zod"

/**
 * `create`: the visitor ticked the ÁSZF on the REGISTRATION page, so a Google sign-in with no account behind it may make one. The sign-in page never sends it: an unknown Google address there is `no_account`.
 */
export const StorePostGoogleLoginComplete = z
  .object({
    create: z.boolean().optional(),
  })
  .strict()

export const StorePostGoogleLoginConfirm = z
  .object({
    token: z.string().min(10).max(2000),
  })
  .strict()

export type StorePostGoogleLoginConfirmType = z.infer<
  typeof StorePostGoogleLoginConfirm
>

export type StorePostGoogleLoginCompleteType = z.infer<
  typeof StorePostGoogleLoginComplete
>
