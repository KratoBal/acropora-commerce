import { z } from "@medusajs/framework/zod"

/**
 * `create`: the visitor ticked the ÁSZF on the REGISTRATION page, so a Google sign-in with no account behind it may make one. The sign-in page never sends it: an unknown Google address there is `no_account`.
 */
export const StorePostGoogleLoginComplete = z
  .object({
    create: z.boolean().optional(),
    /** the storefront's language (slice 3): the confirmation mail and the notice are written in it; Hungarian when absent */
    locale: z.enum(["hu", "en"]).optional(),
    /** the registration page's names (prefilled from Google, the visitor may change them): used only when `create` makes the account */
    first_name: z.string().trim().min(1).max(100).optional(),
    last_name: z.string().trim().min(1).max(100).optional(),
  })
  .strict()

export const StorePostGoogleLoginConfirm = z
  .object({
    token: z.string().min(10).max(2000),
    /** the language of the page the link opened (slice 3): the notice of the tie is written in it; Hungarian when absent */
    locale: z.enum(["hu", "en"]).optional(),
  })
  .strict()

export type StorePostGoogleLoginConfirmType = z.infer<
  typeof StorePostGoogleLoginConfirm
>

export type StorePostGoogleLoginCompleteType = z.infer<
  typeof StorePostGoogleLoginComplete
>
