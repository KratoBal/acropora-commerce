import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { errorText } from "../../../workflows/utils/error-text"
import { lineReferenceOnAdd } from "../../../workflows/utils/line-reference-on-add"
import { OMNIBUS_LINE_KEY } from "../../../workflows/utils/omnibus-line-snapshot"

type Item = { variant_id?: string; metadata?: Record<string, unknown> | null }

/**
 * `POST /store/carts/:id/line-items`: see `line-reference-on-add`. An item that brings metadata of its own is left alone.
 * NEVER FAILS THE ADD: without the reference the item goes on as before, on a line of its own.
 */
export async function carryLineReference(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  // the validated body is what the route reads; before validation it is the raw one
  const item = (req.validatedBody ?? req.body) as Item | undefined
  const cartId = req.params.id
  if (item?.variant_id && cartId && Object.keys(item.metadata ?? {}).length === 0) {
    try {
      const reference = await lineReferenceOnAdd(req.scope, cartId, item.variant_id)
      if (reference) item.metadata = { [OMNIBUS_LINE_KEY]: reference }
    } catch (error) {
      req.scope
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(`Cart ${cartId}: the line reference could not be read for an added item: ${errorText(error)}`)
    }
  }
  next()
}
