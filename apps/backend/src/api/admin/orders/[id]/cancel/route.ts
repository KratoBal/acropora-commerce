import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { cancelOrderWorkflow } from "@medusajs/medusa/core-flows"

import { noteMoneyAfterCancel } from "../../../../../workflows/utils/money-after-cancel"
import { prepareOrderCancel } from "../../../../../workflows/utils/order-cancel-guard"
import { moneyAfterCancelOperations, orderCancelOperations } from "../../../../../workflows/utils/order-cancel-guard-operations"
import { orderPaymentLock } from "../../../../../workflows/utils/order-payment/lock"
import { answerRefusal } from "../../../../refusal"
import { errorText } from "../../../../../workflows/utils/error-text"

/**
 * THE ADMIN'S OWN CANCEL. This file stands in for Medusa's route of the same path (the loader lets the later one win), so everything
 * Medusa puts before it (the login, the permission, the query fields) still runs, and it answers as Medusa's does (`{ order }`,
 * @medusajs/medusa 2.24.2 api/admin/orders/[id]/cancel/route.js).
 *
 * WHY IT IS OURS: the captured money is refunded first with a call that fails loudly (Medusa's own refund inside the cancel swallows a
 * failure), a mixed cart's shipped order is not canceled while the pickup part still rides on its hold (`prepareOrderCancel`), and all of
 * it runs UNDER THE ORDER'S PAYMENT LOCK with the check of the money after it (card ebd2383d). Until then a middleware did the first part
 * and passed the cancel on with `next()`, which cannot be awaited, so no lock could cover the two together.
 */
export const POST = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const orderId = req.params.id
  const actorId = req.auth_context?.actor_id

  let outcome: { message: string } | { left: number }
  try {
    outcome = await orderPaymentLock(req.scope)(orderId, async () => {
      let prepared: Awaited<ReturnType<typeof prepareOrderCancel>>
      try {
        prepared = await prepareOrderCancel(orderId, orderCancelOperations(req.scope, actorId))
      } catch (error) {
        return { message: `A rendelés nincs törölve: ${errorText(error)}` }
      }
      if (prepared.action === "refuse") return { message: prepared.message }

      try {
        await cancelOrderWorkflow(req.scope).run({ input: { order_id: orderId, canceled_by: actorId } })
      } catch (error) {
        throw withNote(error, prepared.cardNote)
      }
      return noteMoneyAfterCancel(orderId, moneyAfterCancelOperations(req.scope, actorId))
    })
  } catch (error) {
    if (answerRefusal(res, error)) return
    throw error
  }

  if ("message" in outcome) {
    res.status(400).json({ type: "not_allowed", message: outcome.message })
    return
  }
  if (outcome.left > 0) {
    // the order IS canceled; the answer is an error so that the person who pressed it reads this
    res.status(400).json({
      type: "not_allowed",
      message: `A rendelés le van mondva, de ${outcome.left} Ft nem ment vissza a vevőnek. Térítsd vissza kézzel; a rendelés oldala az OS-ben is jelzi, amíg nincs rendezve.`,
    })
    return
  }

  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "order", filters: { id: orderId }, fields: req.queryConfig?.fields ?? ["id", "status"] })
  res.status(200).json({ order: data[0] })
}

/**
 * MEDUSA'S OWN CANCEL CAN STILL FAIL after the guard took the sold gift card back, and its error knows nothing of the card: the note
 * goes on the end of the error's sentence, its type stays (card 2f06b6cb).
 */
const withNote = (error: unknown, note: string | undefined): unknown => {
  const { message, type } = (error ?? {}) as { message?: unknown; type?: unknown }
  if (!note || typeof message !== "string") return error
  return new MedusaError(
    typeof type === "string" ? type : MedusaError.Types.UNEXPECTED_STATE,
    `${message.replace(/[.\s]+$/, "")}.${note}`
  )
}
