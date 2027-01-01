"use server"

import { megosztottKorlat } from "@lib/data/megosztott-korlat"
import { headers } from "next/headers"

import { sdk } from "@lib/config"
import { vendegOsszesEngedelyezett } from "@lib/data/vendeg-osszes"
import { vevoiAjtoFejlec } from "@lib/util/vevoi-ajto-fejlec"
import { hibaAllapota } from "@lib/util/kedvezmeny-uzenet"
import {
  lookupKindOfStatus,
  type GuestOrder,
  type GuestOrderLookupResult,
} from "@lib/util/guest-order"
import {
  engedelyezett,
  KERESES_KORLAT,
  latogatoKulcs,
} from "@lib/util/vendeg-korlat"

/** Latogatonkent (IP) a rendeles-keresesek korlatja, ebben a kirakat-folyamatban (lasd `vendeg-korlat.ts`). */
const korlat = megosztottKorlat("vendeg-rendeles", KERESES_KORLAT)

/**
 * The guest order lookup (V1.1): the order number and the e-mail address go to the backend, nothing is
 * cached (the state changes by the minute, and the answer is one customer's), and the address is
 * NEVER logged: a failure writes only the status code.
 */
export async function lookupGuestOrder(input: {
  orderNumber: string
  email: string
}): Promise<GuestOrderLookupResult> {
  // a latogato korlatja a bolt elott: a bolt parankenti keretet egyetlen latogato ne tudja elhasznalni
  const fejlec = await headers()
  if (
    !(await engedelyezett(korlat, latogatoKulcs(fejlec))) ||
    !(await vendegOsszesEngedelyezett(fejlec))
  )
    return { ok: false, kind: lookupKindOfStatus(429) }
  try {
    const answer = await sdk.client.fetch<{ orders?: GuestOrder[] }>(
      "/store/guest-orders/lookup",
      {
        method: "POST",
        headers: vevoiAjtoFejlec(),
        body: {
          order_number: input.orderNumber.trim(),
          email: input.email.trim(),
        },
        cache: "no-store",
      },
    )
    return Array.isArray(answer?.orders) && answer.orders.length > 0
      ? { ok: true, orders: answer.orders }
      : { ok: false, kind: "unavailable" }
  } catch (hiba) {
    const status = hibaAllapota(hiba)
    if (status !== 404)
      console.error(
        "A vendég rendelés-keresés nem sikerült:",
        status ?? "(nincs állapotkód)",
      )
    return { ok: false, kind: lookupKindOfStatus(status) }
  }
}
