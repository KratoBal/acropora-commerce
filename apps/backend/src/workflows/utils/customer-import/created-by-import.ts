import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"

import { UNAS_IMPORT_MARK } from "./unas-customers"

/**
 * WAS THIS CUSTOMER MADE BY THE UNAS CUSTOMER IMPORT (K6), not by a registration? The import calls the customer module's
 * `createCustomers` (`applyCustomerImport`), and the module's ORM hook turns every created row into a `customer.created` event
 * (an internal one, which the Redis event bus still hands to every subscriber). Without this check every old UNAS customer would get
 * the welcome mail and the sign-up bonus on top of the K7 opening balance, the moment the import runs (nautilus, 2026-12-22).
 *
 * The import marks every customer it CREATES with `metadata.unas_import` (`unasMetadata`); the other two branches (a guest promoted,
 * a verified account annotated) update an existing customer, which raises no `customer.created`. A registration never carries the
 * mark. A failed read answers `false`: the registration then goes on as before, and the subscriber's own read decides.
 */
export const createdByUnasImport = async (container: Pick<MedusaContainer, "resolve">, customerId: string): Promise<boolean> => {
  try {
    const customers = container.resolve(Modules.CUSTOMER) as {
      retrieveCustomer(id: string, config: { select: string[] }): Promise<{ metadata?: Record<string, unknown> | null } | null>
    }
    const customer = await customers.retrieveCustomer(customerId, { select: ["id", "metadata"] })
    return customer?.metadata?.unas_import === UNAS_IMPORT_MARK
  } catch {
    return false
  }
}
