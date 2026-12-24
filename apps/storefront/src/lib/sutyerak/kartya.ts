import type { HttpTypes } from "@medusajs/types"

import { getPricesForVariant } from "@lib/util/get-product-price"
import {
  valtozatKaphato,
  variantPriced,
} from "@modules/products/components/stock-state/availability"

import type { SutyerakKartya } from "./szerzodes"

/**
 * A VALASZ ALATTI TERMEKKARTYA A BOLT ADATAIBOL (kartya 99a83bee). Az ar, az athuzott ar (`arCsokkentesOf`, az Omnibus-szabaly) es a rendelhetoseg ugyanazokbol a fuggvenyekbol
 * jon, mint a termeklapon, tehat a kartya nem mondhat mast, mint a lap, ahova visz.
 */
export function termekbolKartya(
  termek: HttpTypes.StoreProduct,
): SutyerakKartya {
  const valtozatok = termek.variants ?? []
  const arak = valtozatok.flatMap((valtozat) => {
    const ar = getPricesForVariant(valtozat as never)
    return ar
      ? [
          {
            most: ar.calculated_price_number,
            eredeti: ar.reduction?.reference_number ?? null,
          },
        ]
      : []
  })
  const elso = arak[0]
  const egyAr =
    elso !== undefined &&
    arak.length === valtozatok.length &&
    arak.every((ar) => ar.most === elso.most && ar.eredeti === elso.eredeti)
  const vehetok = valtozatok.filter(
    (valtozat) => valtozatKaphato(valtozat) && variantPriced(valtozat),
  )
  return {
    handle: termek.handle ?? "",
    nev: termek.title ?? "",
    kep: termek.thumbnail ?? termek.images?.[0]?.url ?? null,
    ar: egyAr ? elso : null,
    rendelheto: vehetok.length > 0,
    valtozatId: valtozatok.length === 1 ? (vehetok[0]?.id ?? null) : null,
  }
}
