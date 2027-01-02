"use server"

import { updateTag } from "next/cache"

import { BOLT_CIME, BOLT_KULCS } from "@lib/config"
import { boltKeres } from "@lib/util/bolt-keres"
import {
  type KosarLinkHiba,
  kosarLinkHiba,
  kosarLinkValasz,
  type KosarLinkNezet,
} from "@lib/util/kosar-link"

import { retrieveCart } from "./cart"
import { getCacheTag, getCartId, setCartId } from "./cookies"

/** A token a kérés TÖRZSÉBEN megy: az útvonal a naplókban marad, a törzs nem. */
const keres = <T>(ut: string, body: Record<string, string>) =>
  boltKeres<T>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut,
    method: "POST",
    body,
  })

const hiba = (
  mi: string,
  valasz: { allapot?: number; kod?: string },
): KosarLinkHiba => {
  console.error(
    `A telefonos kosár ${mi} nem sikerült:`,
    valasz.allapot ?? "(nincs állapotkód)",
    valasz.kod ?? "(nincs kód)",
  )
  return { ok: false, kulcs: kosarLinkHiba(valasz.allapot, valasz.kod) }
}

export async function kosarLinkNezet(
  token: string,
): Promise<({ ok: true } & { nezet: KosarLinkNezet }) | KosarLinkHiba> {
  const valasz = await keres<KosarLinkNezet>("/store/staff-cart-link", {
    token,
  })
  return valasz.ok
    ? { ok: true, nezet: valasz.adat }
    : hiba("megnézése", valasz)
}

/**
 * Egyezésnél a kosár azonosítója a kosár-sütibe kerül, és NEM megy a böngésző szkriptjeinek. `foglalt`: a háttér mondata, ha egy
 * egyedi darab most más kosarában van. Ha a böngészőben MÁSIK, nem üres kosár van, a süti csak a vevő kifejezett `csere`
 * válaszára íródik át (`masikKosar`).
 */
export async function kosarLinkMegnyitas(
  token: string,
  beirt: string,
  csere = false,
): Promise<
  | { ok: true; masikKosar: false; foglalt: string | null }
  | { ok: true; masikKosar: true }
  | KosarLinkHiba
> {
  const valasz = await keres<{ cart_id: string; held: string | null }>(
    "/store/staff-cart-link/open",
    { token, ...kosarLinkValasz(beirt) },
  )
  if (!valasz.ok) return hiba("megnyitása", valasz)
  const mostani = await getCartId()
  if (!csere && mostani && mostani !== valasz.adat.cart_id) {
    const kosar = await retrieveCart(mostani)
    if (kosar?.items?.length) return { ok: true, masikKosar: true }
  }
  await setCartId(valasz.adat.cart_id)
  updateTag(await getCacheTag("carts"))
  return { ok: true, masikKosar: false, foglalt: valasz.adat.held }
}
