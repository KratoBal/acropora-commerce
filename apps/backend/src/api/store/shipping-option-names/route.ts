import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { shippingFixedNames, shippingTextKeys } from "../../../workflows/utils/webshop-mail/shipping-name"

/**
 * WHICH DICTIONARY KEY NAMES WHICH DELIVERY OPTION (card acf45cd3: an English buyer read "GLS házhozszállítás" on the payment
 * step, the confirmation and the account). The option in Medusa has one, Hungarian, name; an order keeps that name.
 */
export const GET = async (_req: MedusaRequest, res: MedusaResponse): Promise<void> => {
  res.json({ text_keys: shippingTextKeys(), fixed_names: shippingFixedNames() })
}
