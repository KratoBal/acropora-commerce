import { z } from "@medusajs/framework/zod"

import { SETTLED_BY_MAX, SETTLED_NOTE_MAX } from "../../../workflows/utils/manual-refund-settle"

/** Who settled the hand refund (the OS user's name) and an optional short note. Nothing else is accepted. */
export const AdminPostManualRefundSettle = z
  .object({
    settled_by: z.string().trim().min(1).max(SETTLED_BY_MAX),
    note: z.string().max(SETTLED_NOTE_MAX).nullable().optional(),
  })
  .strict()

export type AdminPostManualRefundSettleType = z.infer<typeof AdminPostManualRefundSettle>

/** The bank transfer sent back by hand: the OS user's name, the day it was sent, and the amount the OS showed. */
export const AdminPostTransferRefund = z
  .object({
    by: z.string().trim().min(1).max(SETTLED_BY_MAX),
    refunded_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amount: z.number().int().positive(),
  })
  .strict()

export type AdminPostTransferRefundType = z.infer<typeof AdminPostTransferRefund>
