import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

/**
 * MEDUSA'S ORDER TRANSFER (`/store/orders/:id/transfer/request|accept|decline|cancel`) IS CLOSED (card 39812cc5; barracuda 86285).
 *
 * `request` answers any signed-in customer with a GUEST order's data (name, address, phone, e-mail) for the order's id alone, and
 * opens a pending change on the order that can block its editing; the order read is guarded (order-read-guard.ts), this door was
 * not. The shop cannot finish a transfer anyway: no mail carries the accept link, and no page offers the request. So all four are
 * refused at the door, mounted without a method on the parameterised prefix, so every method and sub-path meets it.
 */
export const refuseOrderTransfer = (
  _req: MedusaRequest,
  res: MedusaResponse,
  _next: MedusaNextFunction
) => {
  res.status(404).json({
    type: "not_found",
    message: "Order transfer is not available in this shop.",
  })
}
