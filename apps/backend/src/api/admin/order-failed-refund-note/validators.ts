import { z } from "@medusajs/framework/zod"

import { NOTE_SETTLED_HOW } from "../../../workflows/utils/failed-refunds"
import { SETTLED_BY_MAX } from "../../../workflows/utils/manual-refund-settle"

/** Which note, as the page showed it. */
const ref = { refund_id: z.string().min(1).max(100), stripe_id: z.string().min(1).max(100), covered: z.boolean() }

export const AdminPostFailedRefundNoteReopen = z.object(ref).strict()
export type AdminPostFailedRefundNoteReopenType = z.infer<typeof AdminPostFailedRefundNoteReopen>

/** And how it was put right: the OS asks, nothing is assumed (`NoteSettlement`). */
export const AdminPostFailedRefundNoteSettle = z
  .object({ ...ref, how: z.enum(NOTE_SETTLED_HOW), by: z.string().trim().min(1).max(SETTLED_BY_MAX), reason: z.string().trim().min(1).max(500) })
  .strict()
export type AdminPostFailedRefundNoteSettleType = z.infer<typeof AdminPostFailedRefundNoteSettle>
