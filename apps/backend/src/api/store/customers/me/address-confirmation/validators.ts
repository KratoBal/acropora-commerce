import { z } from "@medusajs/framework/zod"

export const StorePostAddressConfirm = z.object({ token: z.string().min(10).max(2000) }).strict()
export type StorePostAddressConfirmType = z.infer<typeof StorePostAddressConfirm>
