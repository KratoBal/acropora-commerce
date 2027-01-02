import { MedusaError } from "@medusajs/framework/utils"

import { paymentLinkConfig } from "../../../workflows/utils/order-payment/link-config"

/** Without the server's secret no link was ever made: every token reads "not found". */
export const staffLinkSecret = (): string => {
  const config = paymentLinkConfig()
  if (!config) throw new MedusaError(MedusaError.Types.NOT_FOUND, "A link nem található.")
  return config.secret
}
