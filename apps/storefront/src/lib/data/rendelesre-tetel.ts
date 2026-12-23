import { sdk } from "@lib/config"
import {
  varRendelesreTetel,
  type RendelesreValtozat,
} from "@lib/util/rendelesre-tetel"
import { HttpTypes } from "@medusajs/types"

/**
 * A kosar teteleinek FRISS keszlete (a kosar-valasz nem hozza az `inventory_quantity` mezot). Gyorsitotar nelkul: ez a
 * penztar egy igeretet dont el. Hibanal `false`: a modok a mai szoveget mutatjak.
 */
export async function kosarVarRendelesreTetelt(
  cart: Pick<HttpTypes.StoreCart, "items">,
): Promise<boolean> {
  const tetelek = cart.items ?? []
  const ids = tetelek
    .flatMap((t) => (t.product_id ? [t.product_id] : []))
    .filter((id, i, mind) => mind.indexOf(id) === i)
  if (!ids.length) return false
  try {
    const { products } = await sdk.client.fetch<{
      products?: { variants?: RendelesreValtozat[] | null }[]
    }>("/store/products", {
      method: "GET",
      query: {
        id: ids,
        fields:
          "id,variants.id,variants.manage_inventory,variants.allow_backorder,+variants.inventory_quantity",
        limit: ids.length,
      },
      cache: "no-store",
    })
    return varRendelesreTetel(
      tetelek,
      (products ?? []).flatMap((p) => p.variants ?? []),
    )
  } catch {
    return false
  }
}
