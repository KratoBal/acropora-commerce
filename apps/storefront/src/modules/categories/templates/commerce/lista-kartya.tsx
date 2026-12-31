import type { HttpTypes } from "@medusajs/types"

import type { Translate } from "@lib/i18n/dictionary"
import A2Kartya from "@modules/products/components/related-products/a2-kartya"

import EloAllatKartya from "./elo-allat-kartya"
import CommerceTermekKartya from "./termek-kartya"

/** The grid of the A v2 product lists (category, search results). */
export const A2_RACS =
  "grid grid-cols-2 gap-[var(--s-3)] small:grid-cols-3 small:gap-[var(--s-4)] large:grid-cols-4"

/**
 * THE ONE CARD OF A PRODUCT LIST, used by the list pages and the search results: a live animal gets the live-animal card (no quick add to cart), anything else the A card in the A v2 look and the technical
 * card without it. The caller decides what is a live animal; the two `tomor` flags keep each page's old compact sizes.
 */
export default function ListaKartya({
  product,
  eloAllat,
  elso,
  t,
  a2,
  tomorElo,
  tomorMuszaki,
}: {
  product: HttpTypes.StoreProduct
  eloAllat: boolean
  /** The first card of the list: its image is not lazy. */
  elso: boolean
  t: Translate
  /** The A v2 look: the page's country and the vevoi translator; missing: the old cards. */
  a2?: { countryCode: string; t: Translate }
  tomorElo?: boolean
  tomorMuszaki?: boolean
}) {
  if (eloAllat)
    return (
      <EloAllatKartya
        product={product}
        elso={elso}
        t={t}
        tomor={tomorElo}
        gombFelirat={a2?.t("ujKezdolap.view")}
        kerek={Boolean(a2)}
      />
    )
  if (a2)
    return <A2Kartya product={product} countryCode={a2.countryCode} t={a2.t} />
  return (
    <CommerceTermekKartya
      product={product}
      elso={elso}
      t={t}
      tomor={tomorMuszaki}
    />
  )
}
