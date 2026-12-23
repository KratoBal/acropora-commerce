import type { HttpTypes } from "@medusajs/types"

import {
  maximumOrderQuantity,
  minimumOrderQuantity,
  orderQuantityStep,
} from "@modules/products/components/product-actions/minimum-order-quantity"
import {
  uniquePieceOf,
  variantPriced,
  variantPurchasable,
} from "@modules/products/components/stock-state/availability"

/**
 * A GYORS "KOSARBA" GOMB FELTETELE AZ A V2 KARTYAN (card e9517f61, termekoldal 2. kor). A gomb EGY kattintassal tesz egy darabot a kosarba, ezert csak ott all, ahol ez egyertelmu:
 * pontosan EGY valtozat, ami most megveheto, nem egyedi peldany (annak foglalasi szabalya van, a termeklap vezeti), es a termek rendelesi szabalya egy darab (minimum 1, lepeskoz 1): minden
 * mas kartyan a gomb "Megnezem", a termeklapra visz. A rendelesi maximumot a kosarba-tetel a szerveren ellenorzi, ezert atadjuk.
 */
export type GyorsKosar = {
  variantId: string
  rendelesiMaximum: number | null
}

export function gyorsKosarFeltetel(
  termek: Pick<HttpTypes.StoreProduct, "variants" | "metadata">,
): GyorsKosar | null {
  const valtozatok = termek.variants ?? []
  if (valtozatok.length !== 1) return null
  const valtozat = valtozatok[0]
  if (!valtozat?.id || !variantPurchasable(valtozat)) return null
  // ar nelkul a bolt elutasitana
  if (!variantPriced(valtozat)) return null
  if (uniquePieceOf(termek.metadata)) return null
  if (minimumOrderQuantity(termek) !== 1 || orderQuantityStep(termek) !== 1)
    return null
  return {
    variantId: valtozat.id,
    rendelesiMaximum: maximumOrderQuantity(termek),
  }
}
