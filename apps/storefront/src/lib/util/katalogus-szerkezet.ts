import { anyVariantPurchasable } from "@modules/products/components/stock-state/availability"

import { markaSorok, type MarkaSor } from "./marka-szuro"

/**
 * THE CATALOGUE'S STRUCTURE: how many products a category holds, which brands, and which photos a category tile may borrow. The shape
 * of the shop, not its prices: every consumer gets a count, a brand row or a picture address, never a price or a stock figure. The
 * price below only RANKS the photo candidates and does not leave this file, because the structure may be minutes old (see
 * `lib/szerver/katalogus-szerkezet.ts`) and an old price must not reach a buyer.
 *
 * The answers equal the shop's own per-category queries. Measured 2026-12-23 on the test shop, 212 categories: the same count, the
 * same first twelve products in the same order, and the same first photo for every category and every subtree.
 */
export type SzerkezetTermek = {
  id: string
  thumbnail?: string | null
  collection?: { id?: string | null; title?: string | null } | null
  categories?: { id: string }[] | null
  variants?:
    | {
        manage_inventory?: boolean | null
        allow_backorder?: boolean | null
        inventory_quantity?: number | null
        calculated_price?: { calculated_amount?: number | null } | null
      }[]
    | null
}

export type KatalogusSzerkezet = {
  /** Products in ANY of the categories, each counted once (the shop's own `category_id` filter). */
  darab(kategoriaIdk: readonly string[]): number
  /** Brands with their product count; without a category: the whole shop. */
  markak(kategoriaId?: string): MarkaSor[]
  /** Photo candidates for a tile: of the first thirty products the purchasable ones with a photo, the most expensive first. */
  kepJeloltek(kategoriaIdk: readonly string[]): string[]
  /** The products (ids) in any of the categories. */
  termekIdk(kategoriaIdk: readonly string[]): Set<string>
  /** The first photo in the categories, or `null`. */
  elsoKep(kategoriaIdk: readonly string[]): string | null
}

/** From this many products comes a tile's photo (the most expensive one in stock: typically the device, not its accessory). */
const KEP_MINTA = 30

type Tetel = {
  id: string
  kep: string | null
  marka: SzerkezetTermek["collection"]
  veheto: boolean
  rang: number
}

export function szerkezetEpit(
  termekek: readonly SzerkezetTermek[],
): KatalogusSzerkezet {
  const tetelek: Tetel[] = []
  const kategoriankent = new Map<string, number[]>()
  const latott = new Set<string>()
  for (const termek of termekek) {
    // a product can appear twice when the catalogue changes between two pages of the read
    if (latott.has(termek.id)) continue
    latott.add(termek.id)
    const hely = tetelek.length
    tetelek.push({
      id: termek.id,
      kep: termek.thumbnail ?? null,
      marka: termek.collection,
      veheto: anyVariantPurchasable(termek),
      rang: Math.max(
        0,
        ...(termek.variants ?? []).map(
          (v) => v.calculated_price?.calculated_amount ?? 0,
        ),
      ),
    })
    for (const { id } of termek.categories ?? []) {
      const lista = kategoriankent.get(id)
      if (lista) lista.push(hely)
      else kategoriankent.set(id, [hely])
    }
  }

  /** The products of the categories, in the shop's order, each once. */
  const tagok = (kategoriaIdk: readonly string[]): Tetel[] => {
    const helyek = new Set(
      kategoriaIdk.flatMap((id) => kategoriankent.get(id) ?? []),
    )
    return Array.from(helyek)
      .sort((a, b) => a - b)
      .map((hely) => tetelek[hely]!)
  }

  return {
    darab: (idk) => tagok(idk).length,
    markak: (id) =>
      markaSorok(
        (id === undefined ? tetelek : tagok([id])).map(({ marka }) => ({
          collection: marka,
        })),
      ),
    kepJeloltek: (idk) =>
      tagok(idk)
        .slice(0, KEP_MINTA)
        .filter(({ kep, veheto }) => kep && veheto)
        .sort((a, b) => b.rang - a.rang)
        .map(({ kep }) => kep as string),
    termekIdk: (idk) => new Set(tagok(idk).map(({ id }) => id)),
    elsoKep: (idk) => tagok(idk).find(({ kep }) => kep)?.kep ?? null,
  }
}
