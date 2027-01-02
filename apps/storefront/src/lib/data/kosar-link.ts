"use server"

import { updateTag } from "next/cache"

import { BOLT_CIME, BOLT_KULCS, sdk } from "@lib/config"
import { boltKeres } from "@lib/util/bolt-keres"
import {
  type KosarLinkHiba,
  kosarLinkHiba,
  kosarLinkValasz,
  type KosarLinkNezet,
} from "@lib/util/kosar-link"

import { retrieveCart } from "./cart"
import { getAuthHeaders, getCacheTag, getCartId, setCartId } from "./cookies"
import { kosarLezarult } from "./leadott-kosar"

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
 * A belépett vevő a VENDÉG kosarat a fiókjához veszi, ugyanúgy, mint belépéskor (`transferCart`): különben a rendelés nem
 * kerülne a fiókjába, és a pontjait sem használhatná. Ha nem sikerül (lejárt belépés), vendégként megy tovább.
 */
async function fiokhozVeszi(cartId: string) {
  const headers = await getAuthHeaders()
  if (!("authorization" in headers)) return
  try {
    await sdk.store.cart.transferCart(cartId, {}, headers)
  } catch (error) {
    console.error(
      "A telefonos kosár fiókhoz kötése nem sikerült:",
      (error as Error)?.name ?? "(ismeretlen hiba)",
    )
  }
}

/**
 * Egyezésnél a kosár azonosítója a kosár-sütibe kerül, és NEM megy a böngésző szkriptjeinek. `foglalt`: a háttér mondata, ha egy
 * egyedi darab most más kosarában van. Ha a böngészőben MÁSIK, nem üres kosár van, a süti csak a vevő kifejezett `csere`
 * válaszára íródik át (`masikKosar`). A már rendeléssé lett régi kosár nem számít másik kosárnak. A fiókhoz kötött kosár
 * (`account_bound`) nem kerül át ahhoz, aki épp be van lépve.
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
  const valasz = await keres<{
    cart_id: string
    held: string | null
    /** Missing from a backend older than this page. */
    account_bound?: boolean
  }>("/store/staff-cart-link/open", { token, ...kosarLinkValasz(beirt) })
  if (!valasz.ok) return hiba("megnyitása", valasz)
  const mostani = await getCartId()
  if (!csere && mostani && mostani !== valasz.adat.cart_id) {
    // a gyorsítótárazott olvasás leadás után még tele kosarat mutathat (#1411), ezért előbb azt kérdezzük, lezárult-e
    if (!(await kosarLezarult(mostani))) {
      const kosar = await retrieveCart(mostani)
      if (kosar?.items?.length) return { ok: true, masikKosar: true }
    }
  }
  await setCartId(valasz.adat.cart_id)
  // csak kimondott "nem fiókos" kosarat veszünk át: a mezőt még nem küldő háttér fiókos kosara is maradjon a helyén
  if (valasz.adat.account_bound === false)
    await fiokhozVeszi(valasz.adat.cart_id)
  updateTag(await getCacheTag("carts"))
  return { ok: true, masikKosar: false, foglalt: valasz.adat.held }
}
