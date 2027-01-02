import type { Key } from "@lib/i18n/dictionary"
import { KARTYA_NEM_VEHETO_KOD } from "./ajandekkartya-vasarlas"
import { hibaAllapota, SAJAT_KEDVEZMENY_KUPON_KOD } from "./kedvezmeny-uzenet"
import { FOGLALT_KOD, foglaltNevek, nevekKodUtan } from "./kosar-foglalas"

/**
 * MIT MONDUNK A VEVONEK, HA A PENZTAR EGYIK LEPESE NEM MENT AT.
 *
 * === MIERT KELL EGYALTALAN SAJAT MONDAT ===
 *
 * Mind a harom lepes (szallitasi mod, fizetesi mod elokeszitese, rendeles
 * leadasa) szerver-muveletet hiv, es a komponens eddig a DOBOTT kivetel
 * `message` erteket rajzolta ki. Fejlesztoi gepen ez mukodik, produkcioban
 * NEM: a Next a szerver-muveletbol dobott hiba uzenetet lecsereli egy
 * altalanos angol mondatra es egy digestre. A vevo tehat a PENZTARBAN is azt
 * az angol mentoszoveget latta volna, amit a kedvezmenykodnal mar lemertunk
 * (#371, digest 2352313220).
 *
 * A hatart nem a dobas ATIRASA lepi at, hanem a VISSZATERES.
 *
 * === HAROM LEPES, HAROM MONDATPAR, ES NEM EGY KOZOS ===
 *
 * A vagas mindharomnal ugyanaz (4xx kontra minden mas), a MONDATOK viszont nem
 * lehetnek ugyanazok: a vevo mas teendot kap attol, hogy a szallitasi modot
 * kell-e ujravalasztania, vagy a fizetesi modot, vagy azt kell megneznie,
 * atment-e a rendelese. Egy kozos „valami hiba tortent" mondat pontosan azt
 * veszi el, amiert az egeszet csinaljuk.
 *
 * === A RENDELES MONDATA KULON GONDOLKODAST KIVANT ===
 *
 * A masik kettonel a „probald ujra" biztonsagos. A rendelesnel NEM: ha a hiba
 * a valasz utjan keletkezett, a rendeles LEHET, hogy letrejott, es egy vak
 * ujraprobalas masodik rendelest szulhet.
 *
 * ES NEM MERTEM MEG, hogy a Medusa `cart.complete` hivasa idempotens-e (ahhoz
 * valodi rendelest kellene inditani az eles bolton -- azt nem teszek). Ezert a
 * mondat NEM mondja azt, hogy „probald ujra", es azt sem, hogy „ne probald":
 * arra keri a vevot, hogy ELOBB NEZZE MEG. Ez mindket lehetseges vilagban
 * helyes tanacs, es egyikben sem karos.
 */

export const SZALLITAS_ELUTASITVA =
  "Ezt a szállítási módot nem tudtuk beállítani. Válassz másikat."

export const SZALLITAS_MOST_NEM_SIKERULT =
  "A szállítási mód beállítása most nem sikerült. Próbáld meg újra."

export const FIZETES_ELUTASITVA =
  "Ezt a fizetési módot nem tudtuk elindítani. Válassz másikat."

export const FIZETES_MOST_NEM_SIKERULT =
  "A fizetés előkészítése most nem sikerült. Próbáld meg újra."

export const RENDELES_ELUTASITVA =
  "A rendelést nem tudtuk leadni. Nézd át a kosarat és a megadott adatokat."

export const RENDELES_MOST_NEM_SIKERULT =
  "Lehet, hogy a rendelésed létrejött: frissítsd az oldalt, vagy nézd meg a visszaigazoló levelet, mielőtt újra próbálod."

/** A 4xx a vevo valasztasara mutat, minden mas a kapcsolatra. */
function vagas(
  allapot: number | undefined,
  elutasitva: string,
  egyeb: string,
): string {
  return allapot !== undefined && allapot >= 400 && allapot < 500
    ? elutasitva
    : egyeb
}

export function szallitasUzenet(allapot: number | undefined): string {
  return vagas(allapot, SZALLITAS_ELUTASITVA, SZALLITAS_MOST_NEM_SIKERULT)
}

/**
 * A SZÁLLÍTÁSI HIBA SZÓTÁR-KULCSA. A szerver-művelet a magyar mondatot (`uzenet`,
 * a naplónak) ÉS a kulcsot adja vissza; a böngésző a kulcsot a lap nyelvén
 * írja ki. A vágás ugyanaz, mint a `szallitasUzenet`-é: 4xx kontra minden más.
 */
export function szallitasUzenetKod(allapot: number | undefined): Key {
  return allapot !== undefined && allapot >= 400 && allapot < 500
    ? "checkoutShipping.errorRejected"
    : "checkoutShipping.errorFailed"
}

/** A szállítás hibakulcsai a mondataik párjával: a spec ebből veti össze a szótárt a konstansokkal. */
export const SZALLITAS_KULCSOK: readonly [Key, string][] = [
  ["checkoutShipping.errorRejected", SZALLITAS_ELUTASITVA],
  ["checkoutShipping.errorFailed", SZALLITAS_MOST_NEM_SIKERULT],
]

export const MEGJEGYZES_MENTES_HIBA_KOD: Key = "checkoutShipping.errorNoteSave"

const negyszaz = (allapot: number | undefined) =>
  allapot !== undefined && allapot >= 400 && allapot < 500

/** A fizetés hibájának kulcsa: ugyanaz a vágás, mint a `fizetesUzenet`-é. */
export function fizetesUzenetKod(allapot: number | undefined): Key {
  return negyszaz(allapot)
    ? "checkoutPayment.errPaymentRejected"
    : "checkoutPayment.errPaymentFailed"
}

/** A rendelés leadásának hibakulcsa: ugyanaz a vágás, mint a `rendelesUzenet`-é. */
export function rendelesUzenetKod(allapot: number | undefined): Key {
  return negyszaz(allapot)
    ? "checkoutPayment.errOrderRejected"
    : "checkoutPayment.errOrderFailed"
}

export const ASZF_ROGZITES_HIBA_KOD: Key = "checkoutPayment.errAszfSave"

export function fizetesUzenet(allapot: number | undefined): string {
  return vagas(allapot, FIZETES_ELUTASITVA, FIZETES_MOST_NEM_SIKERULT)
}

export function rendelesUzenet(allapot: number | undefined): string {
  return vagas(allapot, RENDELES_ELUTASITVA, RENDELES_MOST_NEM_SIKERULT)
}

/**
 * A HATTER KODJA, HA A KET RENDELESRE BONTAS MEGVALTOZTATNA A KEDVEZMENYT
 * (P4-3c, acrobot dontese 2026-09-29). A Medusa a kedvezmenyt kosaronkent
 * szamolja: egy csak az egesz kosarra teljesulo kupon (minimum-osszeg, vagy
 * csak az elo allatra szolo) a bontas utan elveszne. Ilyenkor semmi nem adodik
 * le, es a vevo megtudja, mit tehet.
 */
export const BONTAS_KEDVEZMENY_KOD = "split_discount_changed"

export const RENDELES_KEDVEZMENY_BONTAS =
  "Az élő állat miatt a kosarad két rendelésre bomlik, és így a kedvezmény nem érvényesíthető ugyanúgy. Add le az élő állatot külön kosárban, vagy távolítsd el a kupont, és próbáld újra."

/**
 * A JOGI KAPU KODJA (kartya f6cb0a51): a hatter nem fogad rendelest, amig a
 * Fogyasztobarat ASZF- es adatkezelesi forrasa nincs beallitva az elfogadas
 * nyelven (magyar rendeleshez a magyar eleg). A vevonek ez nem a kosarrol szol, ezert nem „nezd at a kosarat”.
 * A kod a hatter `legal-documents.ts` fajljaban all; a ketto egyezeset a
 * `penztar-uzenet.spec.ts` rogziti.
 */
export const JOGI_DOKUMENTUM_HIANY_KOD = "legal_documents_missing"

/** A lezáráson megakadt kupon (20713f62): a kódmező mondata, és hogy mit tehet a vevő (a szótár `errPersonalDiscountCoupon` kulcsa). */
export const RENDELES_SAJAT_KEDVEZMENY_KUPON =
  "Ezt a kupont nem tudod felhasználni, mert saját kedvezményed van. Vedd le a kupont a kosárból, és próbáld újra."

/**
 * A HATTER KODJA, HA A KOSAR ARA MEGVALTOZOTT A LEADASIG (kartya ae3b5c4d, mert 2026-12-21: egy lejart akcios arral leadott rendeles). A
 * hatter a leadas es a kartyas fizetes inditasa elott ujraarazza a kosarat; ha egy sor ara elter attol, amit a vevo latott, a leadas
 * megall, MIELOTT barmi terhelodne vagy zarolodna. A kod a hatter `cart-price-guard.ts` fajljaban all (`CART_PRICE_CHANGED_CODE`); a ketto
 * egyezeset a `penztar-uzenet.spec.ts` rogziti.
 */
export const AR_VALTOZOTT_KOD = "cart_price_changed"

/** A hiba uzenete a kosar-ar valtozasat jelzi-e (a hatter kodja `${AR_VALTOZOTT_KOD}:`). */
export const arValtozottAzUzenetben = (hiba: unknown): boolean =>
  (hiba instanceof Error ? hiba.message : String(hiba ?? "")).includes(
    `${AR_VALTOZOTT_KOD}:`,
  )

export const RENDELES_AR_VALTOZOTT =
  "Közben megváltozott a kosarad végösszege (például egy másik lapon módosítottad, vagy lejárt egy akció), ezért a kosarad frissült. Nézd át az új végösszeget, és add le újra a rendelést; a kártyádat nem terheltük."

/** The page is older than the shop behind it: the payment did not start, and only a reload helps. */
export const LAP_ELAVULT =
  "A rendelést most nem tudtuk elindítani. Frissítsd az oldalt, nézd át a végösszeget, és add le újra; a kártyádat nem terheltük."

export const RENDELES_JOGI_HIANY =
  "A rendelést most nem tudjuk fogadni: az ÁSZF és az adatkezelési tájékoztató még nincs közzétéve."

/**
 * A KOSARFOGLALAS KODJA A LEADASNAL (V2.3, kartya 52024fc0): egy egyedi darabot most mas vevo kosara
 * tart. Nem "kozben elkelt" (az a V2.5 utja): a darab felszabadulhat, tehat a vevo ujraprobalhatja.
 * A kod a bolt `cart-hold/policy.ts` fajljaban all (`HELD_CODE`), a kirakat oldalon a `kosar-foglalas.ts`-ben.
 */
export const RENDELES_DARAB_FOGLALT =
  "Ez a darab most egy másik vevő kosarában van, ezért nem tudod megrendelni. Próbáld újra később, vagy válassz hasonló darabot."

/**
 * NINCS ENNYI RAKTARON (kartya 1451a856): a leadas keszlethianya, a termek nevevel; a hatter a termek sorait osszeadva nez.
 * A kod a hatter `sold-lines.ts` fajljaban all (`NOT_ENOUGH_CODE`), a ketto egyezeset a `penztar-uzenet.spec.ts` rogziti.
 */
export const KESZLET_KEVES_KOD = "not_enough_stock"

export const RENDELES_KESZLET_KEVES =
  "{title}: ebből nincs ennyi raktáron. Csökkentsd a darabszámot a kosárban (ha két sorban szerepel, töröld a fölösleget), és add le újra a rendelést."

const kevesNevek = (szoveg: string): string | null =>
  nevekKodUtan(szoveg, KESZLET_KEVES_KOD)?.join(", ") ?? null

/** A keves keszlet miatt elutasitott termekek neve a hibabol, ha ez az ok: a feloldott zarolas utani mondathoz (6f5b8911). */
export const kevesTermekHibabol = (hiba: unknown): string | null =>
  kevesNevek(hiba instanceof Error ? hiba.message : String(hiba ?? ""))

/** Regi kosarban maradt ajandekkartya, amikor kartya nem veheto (7d973b2c): a hatter a zarolas elott allitja meg. */
export const RENDELES_KARTYA_NEM_VEHETO = "Ajándékkártya most nem vásárolható."

/**
 * A CREDIT ON THE CART STOPPED THE PLACING, before anything was charged or held: a gift card or loyalty points on a cart that became two
 * orders, or points that cannot be taken as they stand (spent from another cart since, or switched off). The codes are the shop's
 * (`cart-credit-guard.ts`, `loyalty-credit.ts`); `penztar-uzenet.spec.ts` holds the two sides together. "Look the cart over" would send
 * the customer the wrong way: the way out is to take the credit off.
 */
export const JOVAIRAS_ELUTASITVA: readonly (readonly [string, Key, string])[] =
  [
    [
      "loyalty_mixed_cart",
      "loyaltyPoints.mixedCart",
      "Élő állat és szállítható áru együtt van a kosárban, ilyenkor a pont még nem váltható be. A pontjaid megmaradnak.",
    ],
    [
      "gift_card_mixed_cart",
      "cartPage.giftCardMixedCart",
      "Az ajándékkártya élő állatot és szállítható árut együtt tartalmazó rendelésnél egyelőre nem használható.",
    ],
    [
      "loyalty_points_refused",
      "loyaltyPoints.refused",
      "A hűségpontjaidat így nem tudjuk levonni, ezért a rendelést még nem adtuk le. Vedd le a pontot a rendelésről, és ha van elég pontod, váltsd be újra.",
    ],
  ]

const jovairasElutasitas = (hiba: unknown) => {
  const szoveg = hiba instanceof Error ? hiba.message : String(hiba ?? "")
  return JOVAIRAS_ELUTASITVA.find(([kod]) => szoveg.includes(`${kod}:`))
}

/** The page shows a credit the shop no longer accepts: it has to be read again. */
export const jovairasElutasitva = (hiba: unknown): boolean =>
  !!jovairasElutasitas(hiba)

/**
 * A leadas hibajanak mondata: a bontas kedvezmeny-kodjara a sajat mondata
 * (itt biztonsagos az ujraprobalas, mert semmi nem adodott le), minden masra a
 * mai vagas.
 */
export function rendelesHibaUzenet(hiba: unknown): string {
  const szoveg = hiba instanceof Error ? hiba.message : String(hiba ?? "")
  const jovairas = jovairasElutasitas(hiba)
  if (jovairas) return jovairas[2]
  if (szoveg.includes(JOGI_DOKUMENTUM_HIANY_KOD)) return RENDELES_JOGI_HIANY
  if (szoveg.includes(`${TELEFON_HIANY_KOD}:`)) return RENDELES_TELEFON_HIANY
  // a belépés előtt felvett kupon a lezáráson akad meg (20713f62): ugyanaz a mondat, mint a kódmezőnél
  if (szoveg.includes(SAJAT_KEDVEZMENY_KUPON_KOD))
    return RENDELES_SAJAT_KEDVEZMENY_KUPON
  if (szoveg.includes(`${KARTYA_NEM_VEHETO_KOD}:`))
    return RENDELES_KARTYA_NEM_VEHETO
  if (szoveg.includes(`${FOGLALT_KOD}:`)) return RENDELES_DARAB_FOGLALT
  if (szoveg.includes(`${AR_VALTOZOTT_KOD}:`)) return RENDELES_AR_VALTOZOTT
  const keves = kevesNevek(szoveg)
  if (keves) return RENDELES_KESZLET_KEVES.replace("{title}", () => keves)
  return szoveg.includes(BONTAS_KEDVEZMENY_KOD)
    ? RENDELES_KEDVEZMENY_BONTAS
    : rendelesUzenet(hibaAllapota(hiba))
}

/** A fizetesi munkamenet hibaja: a jogi kapu sajat mondata, minden masra a mai vagas. */
export function fizetesHibaUzenet(hiba: unknown): string {
  const szoveg = hiba instanceof Error ? hiba.message : String(hiba ?? "")
  if (szoveg.includes(`${TELEFON_HIANY_KOD}:`)) return RENDELES_TELEFON_HIANY
  return szoveg.includes(JOGI_DOKUMENTUM_HIANY_KOD)
    ? RENDELES_JOGI_HIANY
    : fizetesUzenet(hibaAllapota(hiba))
}

export function rendelesHibaKod(hiba: unknown): Key {
  const szoveg = hiba instanceof Error ? hiba.message : String(hiba ?? "")
  const jovairas = jovairasElutasitas(hiba)
  if (jovairas) return jovairas[1]
  if (szoveg.includes(JOGI_DOKUMENTUM_HIANY_KOD))
    return "checkoutPayment.errLegalMissing"
  if (szoveg.includes(`${TELEFON_HIANY_KOD}:`))
    return "checkoutPayment.errPhoneMissing"
  if (szoveg.includes(SAJAT_KEDVEZMENY_KUPON_KOD))
    return "checkoutPayment.errPersonalDiscountCoupon"
  if (szoveg.includes(`${KARTYA_NEM_VEHETO_KOD}:`))
    return "giftCardPage.unavailable"
  if (szoveg.includes(`${FOGLALT_KOD}:`))
    return foglaltNevek(szoveg)
      ? "checkoutPayment.errPieceHeldNamed"
      : "checkoutPayment.errPieceHeld"
  if (szoveg.includes(`${AR_VALTOZOTT_KOD}:`))
    return "checkoutPayment.errPriceChanged"
  if (kevesNevek(szoveg)) return "checkoutPayment.errNotEnoughStock"
  return szoveg.includes(BONTAS_KEDVEZMENY_KOD)
    ? "checkoutPayment.errSplitDiscount"
    : rendelesUzenetKod(hibaAllapota(hiba))
}

/**
 * A MONDAT HELYORZOI A LEADAS HIBAJAHOZ: a foglalt darab (darabok) vagy a keves keszletu termek(ek) neve (`{title}`), az
 * `errPieceHeldNamed` es az `errNotEnoughStock` kulcshoz. Mas hibanal `undefined`.
 */
export function rendelesHibaParameterek(
  hiba: unknown,
): { title: string } | undefined {
  const szoveg = hiba instanceof Error ? hiba.message : String(hiba ?? "")
  const nevek = szoveg.includes(`${FOGLALT_KOD}:`) ? foglaltNevek(szoveg) : null
  if (nevek) return { title: nevek.join(", ") }
  const keves = kevesNevek(szoveg)
  return keves ? { title: keves } : undefined
}

export function fizetesHibaKod(hiba: unknown): Key {
  const szoveg = hiba instanceof Error ? hiba.message : String(hiba ?? "")
  if (szoveg.includes(`${TELEFON_HIANY_KOD}:`))
    return "checkoutPayment.errPhoneMissing"
  return szoveg.includes(JOGI_DOKUMENTUM_HIANY_KOD)
    ? "checkoutPayment.errLegalMissing"
    : fizetesUzenetKod(hibaAllapota(hiba))
}

export { hibaAllapota }

/** Az ASZF-elfogadas rogzitese nem sikerult: a fizetes el sem indul. */
export const ASZF_ROGZITES_HIBA =
  "Az ÁSZF elfogadását most nem sikerült rögzíteni, ezért a fizetés nem indult el. Próbáld újra."

/**
 * Ha a vevo megjegyzese nem mentheto (kartya d3b54954): a tovabblepes
 * megall, mert egy csendben elveszett megjegyzes rosszabb a hibauzenetnel.
 * Ures mezovel a vevo tovabbmehet.
 */
export const MEGJEGYZES_MENTES_HIBA =
  "A megjegyzést most nem sikerült elmenteni. Próbáld újra, vagy hagyd üresen a mezőt."

/** A Szallitas lepesen bekert telefonszam mentese nem sikerult (kartya 125456f5). */
export const TELEFON_MENTES_HIBA =
  "A telefonszámot most nem sikerült elmenteni. Próbáld újra."
export const TELEFON_MENTES_HIBA_KOD: Key = "checkoutShipping.errorPhoneSave"

/** A hatter kodja (`delivery-phone.ts`, `DELIVERY_PHONE_MISSING_CODE`): futaros mod telefonszam nelkul; a ketto egyezeset a `penztar-uzenet.spec.ts` rogziti. */
export const TELEFON_HIANY_KOD = "delivery_phone_missing"
export const RENDELES_TELEFON_HIANY =
  "A futáros és csomagpontos szállításhoz telefonszám kell. Menj vissza a Szállítás lépéshez, és add meg."

/** A fizetés és a rendelés mondatainak kulcsai a magyar konstansaik párjával: a spec ebből veti össze a szótárt. */
export const FIZETES_KULCSOK: readonly [Key, string][] = [
  ["checkoutPayment.errPaymentRejected", FIZETES_ELUTASITVA],
  ["checkoutPayment.errPaymentFailed", FIZETES_MOST_NEM_SIKERULT],
  ["checkoutPayment.errOrderRejected", RENDELES_ELUTASITVA],
  ["checkoutPayment.errOrderFailed", RENDELES_MOST_NEM_SIKERULT],
  ["checkoutPayment.errSplitDiscount", RENDELES_KEDVEZMENY_BONTAS],
  ["checkoutPayment.errLegalMissing", RENDELES_JOGI_HIANY],
  ["checkoutPayment.errPieceHeld", RENDELES_DARAB_FOGLALT],
  ["checkoutPayment.errAszfSave", ASZF_ROGZITES_HIBA],
  ["giftCardPage.unavailable", RENDELES_KARTYA_NEM_VEHETO],
]
