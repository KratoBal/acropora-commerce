import "server-only"

import { sdk } from "@lib/config"
import { isStripeLike } from "@lib/constants"
import { getAuthHeaders, getCartId } from "@lib/data/cookies"
import { HttpTypes } from "@medusajs/types"

/**
 * IS THE 3-D SECURE RETURN FOR THE PAYMENT THE CART HAS NOW? (b3ac8a37) The
 * payment step places the order on this without a press, so the answer comes
 * from a read WITHOUT the cache: the card session is made by `stripe-start`,
 * which deliberately does not invalidate the cached cart, and the cached one
 * still shows none. A cart the webhook has placed keeps its authorized
 * session, so it passes too, and the placement leads to the confirmation.
 */
export async function visszateresMegerositve(
  paymentIntent: string | undefined,
): Promise<boolean> {
  const id = await getCartId()
  if (!id || !paymentIntent) return false

  const munkamenetek = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${id}`, {
      method: "GET",
      query: {
        fields:
          "id,payment_collection.payment_sessions.provider_id,payment_collection.payment_sessions.status,payment_collection.payment_sessions.data",
      },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart.payment_collection?.payment_sessions ?? [])
    .catch(() => [])

  // a card session with that intent, and no other one waiting
  const sajat = munkamenetek.find(
    (m) => m.data?.id === paymentIntent && isStripeLike(m.provider_id),
  )
  return (
    !!sajat &&
    sajat.status !== "canceled" &&
    !munkamenetek.some((m) => m !== sajat && m.status === "pending")
  )
}
