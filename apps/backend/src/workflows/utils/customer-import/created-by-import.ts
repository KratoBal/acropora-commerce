import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { UNAS_IMPORT_MARK } from "./unas-customers"

/**
 * WAS THIS CUSTOMER MADE BY THE UNAS CUSTOMER IMPORT (K6), by a registration, or can it not be told? The import calls the customer
 * module's `createCustomers` (`applyCustomerImport`), and the module's ORM hook turns every created row into a `customer.created` event
 * (an internal one, which the Redis event bus still hands to every subscriber). Without this check every old UNAS customer would get
 * the welcome mail and the sign-up bonus on top of the K7 opening balance, the moment the import runs (nautilus, 2026-12-22).
 *
 * The import marks every customer it CREATES with `metadata.unas_import` (`unasMetadata`); the other two branches (a guest promoted,
 * a verified account annotated) update an existing customer, which raises no `customer.created`. A registration never carries the
 * mark; another value or no metadata is a registration.
 *
 * A FAILED READ IS `unknown`, AND `unknown` SENDS NOTHING (barracuda on #1197): the two mistakes do not cost the same. A real
 * registration that misses its welcome mail and bonus can be made good by hand; a mail sent to an imported customer cannot be taken
 * back, and the import creates thousands at once, so a database under load fails exactly when most of these events run. The caller
 * logs the customer id (`logUnknownOrigin`), so a registration left out is found and made good.
 */
export type CustomerOrigin = "import" | "registration" | "unknown"

export const customerOrigin = async (
  container: Pick<MedusaContainer, "resolve">,
  customerId: string
): Promise<{ origin: CustomerOrigin; error?: string }> => {
  try {
    const customers = container.resolve(Modules.CUSTOMER) as {
      retrieveCustomer(id: string, config: { select: string[] }): Promise<{ metadata?: Record<string, unknown> | null } | null>
    }
    const customer = await customers.retrieveCustomer(customerId, { select: ["id", "metadata"] })
    return { origin: customer?.metadata?.unas_import === UNAS_IMPORT_MARK ? "import" : "registration" }
  } catch (error) {
    return { origin: "unknown", error: error instanceof Error ? error.name : "error" }
  }
}

/** The line that makes a registration left out findable: the customer id, the subscriber, the error's kind (never its message). */
export const logUnknownOrigin = (container: Pick<MedusaContainer, "resolve">, customerId: string, subscriber: string, error?: string) => {
  try {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as { warn(message: string): void }
    logger.warn(
      `customer.created ${subscriber}: could not tell an import from a registration for ${customerId} (${error ?? "error"}); nothing sent or credited. If it is a real registration, send the welcome mail and credit the sign-up bonus by hand.`
    )
  } catch {
    // a missing logger must not turn a skipped mail into a crash
  }
}
