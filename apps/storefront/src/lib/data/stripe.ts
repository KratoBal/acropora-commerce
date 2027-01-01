"use server"

import { sdk } from "@lib/config"
import type { Key } from "@lib/i18n/dictionary"
import {
  type ElkeltDarab,
  elkeltDarabokAzUzenetbol,
} from "@lib/util/elkelt-darab"
import {
  arValtozottAzUzenetben,
  jovairasElutasitva,
  fizetesUzenet,
  fizetesUzenetKod,
  hibaAllapota,
  LAP_ELAVULT,
  rendelesHibaKod,
  rendelesHibaParameterek,
  rendelesHibaUzenet,
} from "@lib/util/penztar-uzenet"
import { updateTag } from "next/cache"
import { getAuthHeaders, getCacheTag, setPenztarUzenet } from "./cookies"
import { stripeVisszarendezesHivas } from "./stripe-visszarendezes"

/**
 * A VEGYES KOSÁR KÁRTYÁS FIZETÉSÉNEK VÁLASZTÁSA: a fizetési lépés „Tovább”
 * gombja. A háttér leveszi a korábbi munkamenetet és az utánvét-díjat, hogy az
 * ellenőrzés a kártyával fizetendő összeget mutassa; fizetés NEM indul.
 *
 * Minden ág ÉRTÉKKEL tér vissza, nem dob: a szerver-műveletből dobott hiba
 * üzenetét produkcióban a Next lecseréli (#371).
 */
export async function valasszKartyatVegyesKosarra(cartId: string): Promise<
  | { ok: true }
  | {
      ok: false
      uzenet: string
      kod?: Key
      parameterek?: Record<string, string>
    }
> {
  try {
    const valasz = await sdk.client.fetch<{ rejoined?: boolean }>(
      `/store/carts/${cartId}/card-choose`,
      {
        method: "POST",
        headers: { ...(await getAuthHeaders()) },
      },
    )
    if (valasz?.rejoined) await setPenztarUzenet(cartId, "visszakerult")
  } catch (hiba) {
    console.error(
      "A bankkártyás fizetés választása nem sikerült:",
      hibaAllapota(hiba) ?? "(nincs állapotkód)",
    )
    return {
      ok: false,
      uzenet: fizetesUzenet(hibaAllapota(hiba)),
      kod: fizetesUzenetKod(hibaAllapota(hiba)),
    }
  }

  updateTag(await getCacheTag("carts"))
  return { ok: true }
}

/**
 * A VEGYES KOSÁR STRIPE-FIZETÉSE A LEADÁSKOR (Balázs 2026-10-01, 1-es út):
 * a háttér most bontja a kosarat, és most készíti a két rendelés közös
 * PaymentIntentjét (`stripe-start`); a válaszban a kártya megerősítéséhez
 * kellő titok jön.
 *
 * NINCS `revalidateTag` ITT: a kártya megerősítése még ugyanabban a
 * kezelőben jön, és egy újrarajzolt pénztár a kártyamezőt is újra csatolná.
 * A leadás (`placeOrder`) vagy a visszarendezés frissít utána.
 *
 * AZ ELKELT EGYEDI DARAB (`elkelt`): a gomb a kosárra viszi a vevőt, ahol a
 * darab neve és a „Kiveszem” gomb áll, mint a leadásnál. Értékkel tér vissza,
 * nem átirányít: az express gombnak a tárca lapját is le kell zárnia.
 */
export async function inditsStripeKozosFizetest(
  cartId: string,
  /** The total beside the pressed button: the shop holds nothing at another one (6007ea6d). */
  latottOsszeg: number,
): Promise<
  | { ok: true; titok: string }
  | {
      ok: false
      uzenet: string
      kod?: Key
      parameterek?: Record<string, string>
      elkelt?: ElkeltDarab[]
    }
> {
  // a page left open since an earlier release does not send it: the new page does
  if (typeof latottOsszeg !== "number") {
    return {
      ok: false,
      uzenet: LAP_ELAVULT,
      kod: "checkoutPayment.errStalePage",
    }
  }
  try {
    const valasz = await sdk.client.fetch<{ client_secret?: string | null }>(
      `/store/carts/${cartId}/stripe-start`,
      {
        method: "POST",
        body: { seen_total: latottOsszeg },
        headers: { ...(await getAuthHeaders()) },
      },
    )

    if (!valasz?.client_secret) {
      return {
        ok: false,
        uzenet: rendelesHibaUzenet(undefined),
        kod: rendelesHibaKod(undefined),
      }
    }

    return { ok: true, titok: valasz.client_secret }
  } catch (hiba) {
    console.error(
      "A Stripe-fizetés indítása nem sikerült:",
      hibaAllapota(hiba) ?? "(nincs állapotkód)",
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    // A KOSAR ARA KOZBEN MEGVALTOZOTT (ae3b5c4d): a hatter ujraarazta a kosarat, a gyorsitotarazott nezet a regi osszeget mutatna
    if (arValtozottAzUzenetben(hiba)) {
      // a page drawn from half of a split cart (back from the bank) would show half the total for ever: made whole first
      await stripeVisszarendezesHivas(cartId)
      // the redrawn checkout may be back at the delivery step, where the button that said it is gone
      await setPenztarUzenet(cartId, "arValtozott")
    }
    if (arValtozottAzUzenetben(hiba) || jovairasElutasitva(hiba))
      updateTag(await getCacheTag("carts"))
    const elkeltek = elkeltDarabokAzUzenetbol(
      hiba instanceof Error ? hiba.message : String(hiba),
    )
    return {
      ok: false,
      uzenet: rendelesHibaUzenet(hiba),
      kod: rendelesHibaKod(hiba),
      parameterek: rendelesHibaParameterek(hiba),
      ...(elkeltek ? { elkelt: elkeltek } : {}),
    }
  }
}

/**
 * A KÁRTYÁT A STRIPE ELUTASÍTOTTA (card cdb171a9; Balázs „Sikertelen fizetés” levele): a háttér megkapja a kosár azonosítóját, és csak akkor
 * küld levelet, ha a Stripe MAGA is rögzítette a sikertelen kísérletet (a böngésző szavát nem hiszi el). A hívás NEM dob és nem tart sokáig:
 * a vevő már a kártyaűrlap hibaüzenetét olvassa, a fizetés folytatása nem függ ettől. A `stripeVisszarendezes` ELŐTT kell hívni: a
 * visszarendezés eldobja a fizetési munkameneteket, amiből a háttér a Stripe-azonosítót olvassa.
 */
export async function jelentKartyaElutasitast(cartId: string): Promise<void> {
  try {
    await sdk.client.fetch(`/store/carts/${cartId}/payment-failed`, {
      method: "POST",
      headers: { ...(await getAuthHeaders()) },
    })
  } catch (hiba) {
    console.error(
      "A kártyaelutasítás jelzése nem sikerült:",
      hibaAllapota(hiba) ?? "(nincs állapotkód)",
    )
  }
}

/**
 * A KÖZÖS STRIPE-FIZETÉS NEM JÖTT LÉTRE (elutasított kártya, megszakítás): a
 * sorok visszakerülnek egy kosárba, és a zárolás felszabadul
 * (`stripe-rejoin`). Utána bármelyik fizetési mód újra választható.
 * SZERVER-AKCIÓ: a cache-érvénytelenítés `updateTag`; a route handler (`api/payment-return`) a `stripeVisszarendezesHivas`-t hívja, és maga érvénytelenít.
 */
export async function stripeVisszarendezes(cartId: string): Promise<void> {
  try {
    await stripeVisszarendezesHivas(cartId)
  } finally {
    updateTag(await getCacheTag("carts"))
  }
}
