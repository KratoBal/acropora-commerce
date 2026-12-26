"use server"

import { sdk } from "@lib/config"
import type { BoltiResz } from "@lib/util/bolti-resz"
import { RENDELES_MEGTEKINTES_FEJLEC } from "@lib/util/rendeles-megtekintes"
import {
  bovitsdRendelesMegtekintest,
  getAuthHeaders,
  getRendelesMegtekintes,
} from "./cookies"

/**
 * A bolti resz allapota a kiszallitott rendeleshez, vagy `null`, ha nem tudjuk.
 * A hatter ugyanannak adja ki, mint magat a rendelest (tulajdonos vagy alairt
 * suti). Gyorsitotar nelkul: a lap errol frissul magatol.
 */
export const retrievePickupState = async (
  orderId: string,
): Promise<BoltiResz | null> => {
  const megtekintes = await getRendelesMegtekintes()
  try {
    const { pickup } = await sdk.client.fetch<{ pickup: BoltiResz }>(
      `/store/order-pickup-state/${encodeURIComponent(orderId)}`,
      {
        method: "GET",
        headers: {
          ...(await getAuthHeaders()),
          ...(megtekintes
            ? { [RENDELES_MEGTEKINTES_FEJLEC]: megtekintes }
            : {}),
        },
        cache: "no-store",
      },
    )
    return pickup
  } catch (hiba) {
    console.error(
      "A bolti átvételes rész állapota nem olvasható:",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    return null
  }
}

/**
 * A KESOBB LETREJOTT BOLTI RENDELES IS A VEVOE: a leadaskor kapott suti csak a
 * kiszallitottat nevezi meg. A parositast a HATTER mondja meg (nem a bongeszo),
 * es csak annak, akit a kiszallitott rendeleshez mar beenged; a suti lejarata
 * nem no. Igaz, ha a suti bovult.
 */
export async function vedFelBoltiRendelest(orderId: string): Promise<boolean> {
  const allapot = await retrievePickupState(orderId)
  if (allapot?.state !== "done") return false
  return bovitsdRendelesMegtekintest(orderId, allapot.order_id)
}
