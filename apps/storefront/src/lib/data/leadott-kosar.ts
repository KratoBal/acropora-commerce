import { sdk } from "@lib/config"
import { getAuthHeaders, getCartId } from "@lib/data/cookies"

/** A cart that is already an order; a read that fails is "not known to be one". */
export async function kosarLezarult(id: string): Promise<boolean> {
  return await sdk.client
    .fetch<{ cart?: { completed_at?: string | null } }>(`/store/carts/${id}`, {
      method: "GET",
      query: { fields: "id,completed_at" },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then((valasz) => !!valasz?.cart?.completed_at)
    .catch(() => false)
}

/**
 * THE BROWSER'S OWN CART HAS ALREADY BECOME AN ORDER (card d7578262). The webhook placed it, or the answer to the placing
 * was lost, and the cached cart still looks full. Only the cookie's cart is asked about: nobody can name one from outside.
 */
export async function sajatKosarLeadva(): Promise<boolean> {
  const id = await getCartId()
  return !!id && (await kosarLezarult(id))
}
