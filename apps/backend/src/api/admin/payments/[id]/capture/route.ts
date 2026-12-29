import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { capturePaymentWorkflow } from "@medusajs/medusa/core-flows"

import { adminCaptureOperations } from "../../../../../workflows/utils/admin-capture-guard-operations"
import { orderPaymentLock } from "../../../../../workflows/utils/order-payment/lock"
import { answerRefusal } from "../../../../refusal"

/**
 * THE ADMIN'S OWN CAPTURE, UNDER THE ORDER'S PAYMENT LOCK (card ebd2383d): it takes money, so it runs one at a time with a call-off of the
 * same order. This file stands in for Medusa's route of the same path and does and answers what that does (@medusajs/medusa 2.24.2
 * api/admin/payments/[id]/capture/route.js); Medusa's permission and validation and our amount rule (`captureOnlyOrderTotal`) run
 * before it as before. Inside the lock a payment canceled meanwhile is refused by Medusa itself.
 */
export const POST = async (req: AuthenticatedMedusaRequest<{ amount?: number }>, res: MedusaResponse) => {
  const { id } = req.params
  const capture = async () => {
    await capturePaymentWorkflow(req.scope).run({
      input: { payment_id: id, captured_by: req.auth_context?.actor_id, amount: req.validatedBody?.amount },
    })
  }

  const orderId = (await adminCaptureOperations(req.scope).load(id))?.order?.id
  try {
    // a payment on no order has nothing to be called off
    await (orderId ? orderPaymentLock(req.scope)(orderId, capture) : capture())
  } catch (error) {
    if (answerRefusal(res, error)) return
    throw error
  }

  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "payment", filters: { id }, fields: req.queryConfig?.fields ?? ["id", "amount", "captured_at"] })
  res.status(200).json({ payment: data[0] })
}
