import "server-only"

import { sdk } from "@lib/config"
import {
  getAuthHeaders,
  getCacheTag,
  setRendelesMegtekintes,
} from "@lib/data/cookies"
import { stripeVisszarendezesHivas } from "@lib/data/stripe-visszarendezes"
import { hibaAllapota } from "@lib/util/penztar-uzenet"
import { revalidateTag } from "next/cache"

/** What became of a confirmed payment whose cart is not the one this browser holds. */
export type MasikKosarLeadasa =
  | { rendeles: string }
  /** Nothing was placed and the card hold is off. */
  | { uzenet: "masholElengedve" }
  /** We cannot tell: the order may exist, and a hold may stand. */
  | { uzenet: "masholEllenorzes" }

/**
 * THE BANK'S RETURN IN A BROWSER THAT DOES NOT HOLD THE PAID CART: a bank app that opens the default browser, or a buyer who
 * began a new cart in another tab. The order is placed here, for that payment only (the backend compares it under the cart's
 * lock), and the browser's own cart is not touched. A cart that is already an order answers with that order.
 *
 * Runs in a route handler: `revalidateTag` with an immediate expiry, not `updateTag` (that one throws there).
 */
export async function masikKosarLeadasa(
  cartId: string,
  paymentIntent: string,
): Promise<MasikKosarLeadasa> {
  const lead = async () =>
    sdk.client.fetch<{ orders?: { id: string }[] }>(
      `/store/carts/${encodeURIComponent(cartId)}/complete-split`,
      {
        method: "POST",
        body: { payment_intent: paymentIntent },
        headers: { ...(await getAuthHeaders()) },
      },
    )

  let rendelesek: string[] = []
  try {
    rendelesek = idk(
      await lead().catch((hiba) => {
        // no answer, or a failure of the server's own: once more before anything is released (the buyer has no button to press here,
        // and a placing that did go through answers with its order)
        if ((hibaAllapota(hiba) ?? 500) < 500) throw hiba
        naplo(hiba)
        return lead()
      }),
    )
  } catch (elso) {
    naplo(elso)
    const uzenet = elso instanceof Error ? elso.message : ""
    // another payment is on the cart now, or its lines have just come back: nothing here may be released
    if (/payment_changed|pickup_lines_back/.test(uzenet))
      return { uzenet: "masholEllenorzes" }
    const allas = await stripeVisszarendezesHivas(cartId, {
      kartyaElengedes: true,
    })
    if (allas === "elengedve") return { uzenet: "masholElengedve" }
    // the webhook placed it meanwhile: the same call answers with that order
    if (allas === "leadva")
      rendelesek = await lead()
        .then(idk)
        .catch((masodik) => {
          naplo(masodik)
          return []
        })
  }

  const [elso] = rendelesek
  if (!elso) return { uzenet: "masholEllenorzes" }

  const cimke = await getCacheTag("orders")
  if (cimke) revalidateTag(cimke, { expire: 0 })
  // without it the confirmation shows its neutral form; the order stands either way
  await setRendelesMegtekintes(rendelesek).catch(naplo)
  return { rendeles: elso }
}

const idk = (valasz: { orders?: { id: string }[] } | undefined): string[] =>
  (valasz?.orders ?? []).map((rendeles) => rendeles.id)

const naplo = (hiba: unknown) =>
  console.error(
    "A visszatérő fizetés rendelésének leadása nem sikerült:",
    hibaAllapota(hiba) ?? "(nincs állapotkód)",
  )
