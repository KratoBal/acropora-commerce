import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

/**
 * MEDUSA'S OWN `POST /store/carts/:id/complete` IS NOT A WAY TO PLACE AN ORDER HERE (card ae3b5c4d; barracuda 77479, point 2).
 *
 * The storefront places every order through `/store/carts/:id/complete-split` (and starts the card payment through `stripe-start`):
 * those are the two doors that re-price the cart at the moment of placing (`cart-price-guard.ts`), that take the split of a mixed
 * cart, and that carry the ÁSZF and the legal gates. The stock completion route is open on the Store API next to them, and
 * nothing in the shop calls it (searched: the storefront, the backend, the scripts). Anyone with the publishable key and a cart id
 * could place an order on it with cash on delivery or pay at the shop, at the prices the cart held at its last refresh, with none
 * of the checks. It is refused at the door. The workflows that complete a cart from the inside (`complete-split`, the pay-by-link
 * and the order-payment flows) run the completion workflow directly and do not pass here.
 *
 * A refusal and not a redirect: the answer names the route that exists.
 */
export const refuseStockCartComplete = (
  _req: MedusaRequest,
  res: MedusaResponse,
  _next: MedusaNextFunction
) => {
  res.status(404).json({
    type: "not_found",
    message: "Orders are placed through /store/carts/:id/complete-split.",
  })
}
