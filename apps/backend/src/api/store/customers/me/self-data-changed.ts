import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

/**
 * THE CUSTOMER CHANGED THEIR OWN DATA (card cdb171a9, UNAS text 2; barracuda on commerce #1180). The "data changed" mail is about the
 * customer's OWN change in the shop: the profile, an address added, changed or removed under /store/customers/me. It must NOT follow the
 * customer module's general events: `customer.customer-address.created` comes for EVERY address written, the cutover's customer import
 * (K6: createCustomers with addresses, createCustomerAddresses) and every admin or OS write included, and the workflow event
 * `customer.updated` comes for an admin's edit too. So these store routes say it themselves, after a successful answer, with their own
 * event; the mail listens to that one only.
 */
export const CUSTOMER_SELF_DATA_CHANGED_EVENT = "acropora.customer.self-data-changed"

type EventBus = { emit(message: { name: string; data: { id: string } }): Promise<void> }

export const announceSelfDataChange = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  res.on("finish", () => {
    if (res.statusCode < 200 || res.statusCode >= 300) return
    const id = (req as MedusaRequest & { auth_context?: { actor_id?: string } }).auth_context?.actor_id
    if (!id) return
    try {
      // after the answer: a failed emit costs the mail, never the customer's change
      void req.scope.resolve<EventBus>(Modules.EVENT_BUS).emit({ name: CUSTOMER_SELF_DATA_CHANGED_EVENT, data: { id } }).catch(() => {})
    } catch {
      // no event bus: nothing to tell
    }
  })
  next()
}
