import type { ProductShippingLine } from "@lib/data/product-shipping"

export type HataroSor = ProductShippingLine & { free_from_huf: number }

export type SzallitasHaladas = {
  /** the carriers whose free threshold the goods total has reached, lowest threshold first */
  elertek: HataroSor[]
  /** the next carrier still to reach (the lowest threshold above the total) and how far it is; `null` when every carrier has been reached */
  kovetkezo: { sor: HataroSor; hianyzik: number; szazalek: number } | null
  /** the other carriers that have a threshold above the next one, lowest first */
  tovabbiak: HataroSor[]
}

/**
 * HOW FAR THE GOODS TOTAL IS FROM THE FREE SHIPPING, PER CARRIER (the cart page's bar). Each carrier with a threshold is either REACHED (free now) or not;
 * the bar is the way to the NEXT one: the lowest threshold above the total (Foxpost 30 000 before GLS 50 000 today). A reached carrier is said to be free,
 * never shown with its limit as a condition (2026-12-14, Balázs's cart: at 126 000 Ft the GLS line still read "free above 50 000"). A line with no threshold
 * (heavy goods, never free) does not count; no line with a threshold, or a goods total that is not a positive whole number, is `null` and the bar is not drawn.
 * The goods total is the cart's item total with tax before discounts, the same quantity the backend's `calculateGoodsTotal` compares.
 */
export function szallitasHaladas(
  sorok: readonly ProductShippingLine[] | null | undefined,
  arukOsszege: number,
): SzallitasHaladas | null {
  if (!sorok || !Number.isFinite(arukOsszege) || arukOsszege <= 0) return null
  const hataros = sorok
    .filter(
      (s): s is HataroSor => s.free_from_huf !== null && s.free_from_huf > 0,
    )
    .sort((a, b) => a.free_from_huf - b.free_from_huf)
  if (hataros.length === 0) return null
  const elertek = hataros.filter((s) => arukOsszege >= s.free_from_huf)
  const hatralevok = hataros.filter((s) => arukOsszege < s.free_from_huf)
  const [sor, ...tovabbiak] = hatralevok
  return {
    elertek,
    kovetkezo: sor
      ? {
          sor,
          hianyzik: Math.ceil(sor.free_from_huf - arukOsszege),
          szazalek: Math.floor((arukOsszege / sor.free_from_huf) * 100),
        }
      : null,
    tovabbiak,
  }
}

/**
 * THE CARRIERS THAT ARE FREE FOR THIS GOODS TOTAL, by role (the cart box's rows): a role with a threshold the total has reached. A role with no threshold,
 * or no answer, is not in it (nothing here says "free" about what the shop did not say).
 */
export function ingyenesSzerepek(
  sorok: readonly ProductShippingLine[] | null | undefined,
  arukOsszege: number | null | undefined,
): Set<ProductShippingLine["role"]> {
  const ingyenes = new Set<ProductShippingLine["role"]>()
  if (!sorok || arukOsszege == null || !Number.isFinite(arukOsszege))
    return ingyenes
  for (const s of sorok)
    if (
      s.free_from_huf !== null &&
      s.free_from_huf > 0 &&
      arukOsszege >= s.free_from_huf
    )
      ingyenes.add(s.role)
  return ingyenes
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
