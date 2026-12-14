import type { ProductShippingLine } from "@lib/data/product-shipping"

export type SzallitasHaladas = {
  /** the carrier with the lowest free threshold: the bar's own */
  sor: ProductShippingLine & { free_from_huf: number }
  /** the goods total has reached that threshold */
  eleri: boolean
  /** how many forints are missing; 0 once reached */
  hianyzik: number
  /** 0 to 100, whole */
  szazalek: number
  /** the other carriers that have a threshold, lowest first */
  masok: (ProductShippingLine & { free_from_huf: number })[]
}

/**
 * HOW FAR THE GOODS TOTAL IS FROM THE FREE SHIPPING (the cart page's bar). The bar is the CHEAPEST way to free shipping: the carrier
 * with the lowest threshold (Foxpost 30 000 before GLS 50 000 today); the others are named under it, so the visitor is not told
 * "free" for a carrier he did not choose without seeing the other limit. A line with no threshold (heavy goods, never free) does not
 * count; no line with a threshold, or a goods total that is not a positive whole number, is `null` and the bar is not drawn.
 * The goods total is the cart's item total with tax before discounts, the same quantity the backend's `calculateGoodsTotal` compares.
 */
export function szallitasHaladas(
  sorok: readonly ProductShippingLine[] | null | undefined,
  arukOsszege: number,
): SzallitasHaladas | null {
  if (!sorok || !Number.isFinite(arukOsszege) || arukOsszege <= 0) return null
  const hataros = sorok
    .filter(
      (s): s is ProductShippingLine & { free_from_huf: number } =>
        s.free_from_huf !== null && s.free_from_huf > 0,
    )
    .sort((a, b) => a.free_from_huf - b.free_from_huf)
  const [sor, ...masok] = hataros
  if (!sor) return null
  const eleri = arukOsszege >= sor.free_from_huf
  return {
    sor,
    eleri,
    hianyzik: eleri ? 0 : Math.ceil(sor.free_from_huf - arukOsszege),
    szazalek: eleri ? 100 : Math.floor((arukOsszege / sor.free_from_huf) * 100),
    masok,
  }
}

/**
 * THE LOWEST FREE-SHIPPING THRESHOLD OF A SET OF LINES (the header's strip): the carrier with the lowest limit and that limit, or `null` when no line has one
 * (heavy goods, pickup only, no answer). The same choice the cart's bar makes (`szallitasHaladas`): the cheapest way to free shipping.
 */
export function legalacsonyabbHatar(
  sorok: readonly ProductShippingLine[] | null | undefined,
): (ProductShippingLine & { free_from_huf: number }) | null {
  const hataros = (sorok ?? [])
    .filter(
      (s): s is ProductShippingLine & { free_from_huf: number } =>
        s.free_from_huf !== null && s.free_from_huf > 0,
    )
    .sort((a, b) => a.free_from_huf - b.free_from_huf)
  return hataros[0] ?? null
}
