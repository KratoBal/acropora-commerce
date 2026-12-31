import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { changeFailedRefundNote } from "../../../../../workflows/utils/failed-refunds-operations"
import { answerNoteChange } from "../../answer"
import type { AdminPostFailedRefundNoteSettleType } from "../../validators"

/** POST /admin/order-failed-refund-note/:order_id/settle: a card refund the bank sent back was put right by a person (card a8daad20). Pressed again: the first stays. */
export const POST = async (req: AuthenticatedMedusaRequest<AdminPostFailedRefundNoteSettleType>, res: MedusaResponse) =>
  answerNoteChange(res, await changeFailedRefundNote(req.scope, req.params.order_id, { settle: req.validatedBody }))
