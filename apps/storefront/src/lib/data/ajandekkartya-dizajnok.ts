"use server"

import { sdk } from "@lib/config"
import type { BoltDizajn } from "@lib/util/ajandekkartya-dizajn"
import { hibaAllapota } from "@lib/util/kedvezmeny-uzenet"
import { getPublicCacheOptions } from "./cookies"

const DIZAJN_FRISSITES_MP = 300

/**
 * AZ AJÁNDÉKKÁRTYA DIZÁJNJAI (`GET /store/gift-card-designs`, fc2b3d19 S3): az aktívak, a lap sorrendjében.
 *
 * Üres lista, ha az OS még nem írt dizájnt, VAGY ha a bolt ezt a végpontot még nem ismeri (404: a storefront a backend előtt
 * települt). Mindkét esetben a lap a saját próbakártyáit mutatja, HA kártya most vehető (`veheto`, a végpont `on_sale` mezője, kártya
 * 7d973b2c). Csak a kimondott `false` zárja a lapot: egy régi háttér a mezőt nem adja, ott a lap a mai módon működik. Minden MÁS hiba továbbmegy (a kezdőlap tartalmával azonos
 * indok): egy átmeneti Medusa-hiba ne cserélje le az OS dizájnjait a próbakártyákra, amit az ISR aztán a revalidate idejéig tárolna.
 *
 * A címke (`gift-card-designs`) az `/api/revalidate` útján üríthető: a backend az OS mentésekor hívja.
 */
export async function ajandekkartyaDizajnok(): Promise<{
  dizajnok: BoltDizajn[]
  veheto: boolean
}> {
  try {
    const { designs, on_sale } = await sdk.client.fetch<{
      designs: BoltDizajn[] | null
      on_sale?: boolean
    }>("/store/gift-card-designs", {
      method: "GET",
      next: {
        ...(await getPublicCacheOptions("gift-card-designs")),
        revalidate: DIZAJN_FRISSITES_MP,
      },
    })
    return { dizajnok: designs ?? [], veheto: on_sale !== false }
  } catch (hiba) {
    if (hibaAllapota(hiba) === 404) return { dizajnok: [], veheto: true }
    throw hiba
  }
}
