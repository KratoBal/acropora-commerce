import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { requirePaymentLinkConfig } from "../../../../../workflows/utils/order-payment/link-config"
import { orderPaymentLock } from "../../../../../workflows/utils/order-payment/lock"
import { payByLinkOperations } from "../../../../../workflows/utils/order-payment/operations"
import { completeLinkPaymentUnderLock } from "../../../../../workflows/utils/order-payment/pay-by-link"
import { answerRefusal } from "../../../../refusal"

/**
 * After the card was confirmed on the page: authorized, captured, paid.
 * `{ state: "paid", paid_at }`; safe to call again.
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const { secret } = requirePaymentLinkConfig()
  try {
    res.json(await completeLinkPaymentUnderLock(req.params.token, payByLinkOperations(req.scope), secret, orderPaymentLock(req.scope)))
  } catch (error) {
    if (answerRefusal(res, error, { keepCode: true })) return
    throw error
  }
}
