import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { changeFailedRefundNote } from "../../../../../workflows/utils/failed-refunds-operations"
import { answerNoteChange } from "../../answer"
import type { AdminPostFailedRefundNoteReopenType } from "../../validators"

/** POST /admin/order-failed-refund-note/:order_id/reopen: the settlement was pressed by mistake; the note speaks again. */
export const POST = async (req: AuthenticatedMedusaRequest<AdminPostFailedRefundNoteReopenType>, res: MedusaResponse) =>
  answerNoteChange(res, await changeFailedRefundNote(req.scope, req.params.order_id, { reopen: req.validatedBody }))
