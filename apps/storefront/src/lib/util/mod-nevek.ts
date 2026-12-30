import type { Key, Translate } from "@lib/i18n/dictionary"

/** A store pickup method: its name can no longer be read for the word "átvétel" once it is translated. */
export const BOLTI_ATVETEL_KULCS = "checkoutShipping.storePickup"

/** By option id: the dictionary key of its name, or a name that is the same in every other language (the carrier's mark). */
export type ModNevek = {
  kulcsok: Record<string, string>
  nevek: Record<string, string>
}

type Mod = {
  name?: string | null
  shipping_option_id?: string | null
}

/**
 * THE DELIVERY METHODS OF AN ORDER OR A CART, NAMED IN THE PAGE'S LANGUAGE (card acf45cd3). Medusa keeps the Hungarian name of
 * the option; the shop says which dictionary key each option is, and the name is taken from there. An option the shop does not
 * name keeps its own. A translated store pickup is marked (`bolti_atvetel`), because pages read that off the Hungarian name.
 */
export function modNevekANyelven<T extends { shipping_methods?: Mod[] | null }>(
  rendeles: T,
  { kulcsok, nevek }: ModNevek,
  t: Translate,
): T {
  if (!rendeles.shipping_methods?.length) return rendeles
  return {
    ...rendeles,
    shipping_methods: rendeles.shipping_methods.map((mod) => {
      const id = mod.shipping_option_id ?? ""
      const kulcs = kulcsok[id]
      if (!kulcs) return nevek[id] ? { ...mod, name: nevek[id] } : mod
      return {
        ...mod,
        name: t(kulcs as Key),
        ...(kulcs === BOLTI_ATVETEL_KULCS ? { bolti_atvetel: true } : {}),
      }
    }),
  }
}
