"use server"

import { megosztottKorlat } from "@lib/data/megosztott-korlat"
import { headers } from "next/headers"

import { sdk } from "@lib/config"
import { vendegOsszesEngedelyezett } from "@lib/data/vendeg-osszes"
import { vevoiAjtoFejlec } from "@lib/util/vevoi-ajto-fejlec"
import { hibaAllapota } from "@lib/util/kedvezmeny-uzenet"
import type {
  GuestInvoiceDocument,
  GuestInvoiceResult,
} from "@lib/util/guest-invoice"
import {
  engedelyezett,
  latogatoKulcs,
  SZAMLA_KORLAT,
} from "@lib/util/vendeg-korlat"

/** Latogatonkent (IP) a szamla-kerések korlatja, ebben a kirakat-folyamatban (lasd `vendeg-korlat.ts`). */
const korlat = megosztottKorlat("vendeg-szamla", SZAMLA_KORLAT)

/**
 * The guest's invoice links (V1.1): the order's own number and the e-mail address the customer opened the page with go to the
 * backend, which identifies the order the same way the lookup does and asks the OS for the links. Nothing is cached (a link is
 * single use, and the answer is one customer's); the address is NEVER logged, a failure writes only the status code.
 */
export async function requestGuestInvoice(input: {
  orderNumber: string
  email: string
}): Promise<GuestInvoiceResult> {
  const fejlec = await headers()
  if (
    !(await engedelyezett(korlat, latogatoKulcs(fejlec))) ||
    !(await vendegOsszesEngedelyezett(fejlec))
  )
    return { ok: false, tooMany: true }
  try {
    const answer = await sdk.client.fetch<{
      documents?: GuestInvoiceDocument[]
    }>("/store/guest-orders/invoice", {
      method: "POST",
      headers: vevoiAjtoFejlec(),
      body: {
        order_number: input.orderNumber.trim(),
        email: input.email.trim(),
      },
      cache: "no-store",
    })
    if (!Array.isArray(answer?.documents)) return { ok: false }
    return answer.documents.length > 0
      ? { ok: true, documents: answer.documents }
      : { ok: true, documents: [] }
  } catch (hiba) {
    console.error(
      "A vendég számla-kérés nem sikerült:",
      hibaAllapota(hiba) ?? "(nincs állapotkód)",
    )
    return hibaAllapota(hiba) === 429
      ? { ok: false, tooMany: true }
      : { ok: false }
  }
}
