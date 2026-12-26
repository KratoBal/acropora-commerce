import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { readTransferRefund, recordTransferRefund } from "../../../../../workflows/utils/transfer-refund-mark"
import type { AdminPostTransferRefundType } from "../../validators"

const REFUSED = {
  not_called_off: "Visszautalás csak lemondott vagy sikertelenül lezárt rendelésen jelölhető.",
  settled_by_hand: "Ennél a rendelésnél a visszatérítést már rendezettnek jelölték.",
  nothing_received: "Ennél a rendelésnél nem érkezett be átutalás: nincs mit visszautalni.",
  bad_day: "A visszautalás napja létező, mai vagy korábbi dátum lehet.",
}

/**
 * GET /admin/order-manual-refund/:order_id/transfer -> { recordable, amount, record }
 *
 * What the OS shows before the button: the amount that came in by transfer, the record if there is one (`amount`,
 * `refunded_on`, `by`, `at`), and whether one can be made. Reads only. 404: no such order.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const state = await readTransferRefund(req.scope, req.params.order_id)
  if (!state) {
    res.status(404).json({ message: "Nincs ilyen rendelés." })
    return
  }
  res.json(state)
}

/**
 * POST /admin/order-manual-refund/:order_id/transfer { by, refunded_on, amount }
 *
 * The OS's "Visszautaltuk" button (card 30372fb9): the bank transfer of a called-off order was sent back by hand. It records
 * the amount, the day and who; it moves no money. 404: no such order. 409: an order neither canceled nor closed as
 * unsuccessful, a hand refund already settled, nothing came in by transfer, the amount is not what came in, or the day is not a
 * past one. Pressing it again answers the FIRST record.
 */
export const POST = async (req: AuthenticatedMedusaRequest<AdminPostTransferRefundType>, res: MedusaResponse) => {
  const result = await recordTransferRefund(req.scope, req.params.order_id, req.validatedBody, req.auth_context.actor_id)
  if (result.status === "not_found") {
    res.status(404).json({ message: "Nincs ilyen rendelés." })
    return
  }
  if (result.status === "amount_differs") {
    res.status(409).json({ message: `Átutalással ${result.amount} Ft érkezett be, ennyi jelölhető visszautaltnak. Töltsd újra a rendelést.` })
    return
  }
  if (result.status === "recorded" || result.status === "already") {
    res.json({ ...result.mark, already: result.status === "already" })
    return
  }
  res.status(409).json({ message: REFUSED[result.status] })
}
