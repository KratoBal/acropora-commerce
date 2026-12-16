/**
 * A ROBOTS HAZIREND A HOSZTNEVBOL DOL EL, NEM KORNYEZETI VALTOZOBOL.
 *
 * Ugyanaz a kirakat-kod szolgalja ki a tesztet es az elest, tehat a hazirend nem
 * lehet beegetett. Ket lehetoseg volt, es acrobot dontese (2026-09-10) a hosztnev:
 *
 *   kornyezeti valtozo   el kell hozza jutni MINDEN kornyezetben, es a HIANYA nema:
 *                        egy uj kornyezet, ahol elfelejtik beallitani, csendben a
 *                        rossz oldalra esik
 *   hosztnev             a keresnel MINDIG ott van, nem lehet elfelejteni, es a lap
 *                        maga megmutatja, mit dontott
 *
 * A SZABALY: nev szerinti lista az ELES hosztokrol. Ami rajta van, `allow`;
 * MINDEN MAS `Disallow: /`.
 *
 * === AZ IRANY VALASZTASANAK INDOKA, ES HOGY MIERT NEM FORDITVA ===
 *
 * A ket hiba ara nem egyforma:
 *
 *   a teszt bolt indexelodik   a vevo rossz boltot talal -- kellemetlen, VISSZAFORDITHATO
 *   az eles bolt kitiltodik    a bolt eltunik a keresobol, es a visszaterese HETEK
 *
 * Elsore tehat az "alapertelmezes allow" latszik biztonsagosabbnak. AZERT NEM AZ:
 * az eles Medusa kirakat MA MEG NEM EL (a bolt az UNAS-on all), tehat ma nincs mit
 * elveszteni, es a rossz irany azonnal lathato lenne. Egy nev szerinti lista plusz
 * teszt olcsobb vedelem, mint egy alapertelmezes, ami a SULYOSABB hibat teszi nemava.
 *
 * === A LISTA TARTALMA MERT, NEM TALALT ===
 *
 * `infra/.env.template:23-25` szo szerint: a teszt hoszt `shop-staging.acropora.hu`,
 * es "a kirakat eles neve egyszer shop.acropora.hu lesz".
 *
 * ES EGY HATAR, AMIT KI KELL MONDANI: a `shop.acropora.hu` MA AZ UNAS BOLTOT
 * szolgalja ki, nem ezt a kirakatot (`footer/hivatkozasok.ts` fejlece: "Ma a
 * shop.acropora.hu A VALODI BOLT: ott vasarolnak"). A bejegyzes tehat MA NULLA
 * lapot erint -- akkor lep eletbe, amikor a kirakat tenylegesen odakerul.
 *
 * AMI EBBOL NEM AZ EN DONTESEM: hogy az ELES hazirend tartalma pontosan mi legyen
 * (mely utak tiltottak, van-e sitemap-hivatkozas). Az kimeno, kulso dontes, Balazs
 * ele valo. Az itt allo `allow` a SZERKEZETET adja meg, nem a vegleges tartalmat --
 * es a koltozes pillanata az, amikor ezt vegig kell kerdezni.
 */
export const ELES_HOSZTOK = ["shop.acropora.hu"] as const

/**
 * AZ ELES HOSZTON TILTOTT UTAK (SEO frontend roadmap FE-4, Balazs elfogadta
 * 2026-10-07 07:44 UTC; a rendeles-oldalakkal bovitve, acrobot dontese
 * 2026-10-12 20:46, msg 28998).
 *
 * ORSZAGKODONKENT KIIRVA, `*` NELKUL (barracuda #540 review). A robots.txt-ben a
 * `*` BARMILYEN karaktersort jelent, a `/`-t is, es a szabaly prefix: a
 * csillagos-szegmenses cart-minta egy `/hu/termek/cartridge-...` termeket is
 * tiltana. A lista
 * ezert a regiok orszagkodjaibol keszul, es ket regional ket sort ad.
 *
 * AMI SZANDEKOSAN NINCS BENNE: a kereses (`/hu/store?q=`) es a szurok. Azok
 * `noindex, follow`-t kapnak, es egy tiltott URL noindexet a kereso nem latja
 * (Balazs dontese, 4. pont: "noindex, de robots.txt Disallow-val NE blokkoljuk").
 * A tiltott privat lapokon a noindex is marad: egy mar felfedezett URL-t a
 * Disallow nem vesz ki az indexbol.
 */
/**
 * A KOSAR, A PENZTAR ES A FIOK KIKERULT A TILTOTT UTAK KOZUL (nautilus audit S12, acrobot dontese 2026-12-16, SEO-kerdes): az o lapjaik `noindex, nofollow`
 * meta robotst kapnak, a Google a noindexet viszont csak akkor LATJA, ha letoltheti a lapot. Egy `Disallow` melletti noindex tehat nem erositi egymast:
 * a robot a lapot nem kéri le, a noindexet soha nem olvassa, es egy mar felfedezett cim csupasz URL-kent az indexben maradhat. A harom lap
 * semmi tartalmat nem ad a robotnak (a kosar es a fiok munkamenet-fuggo, a penztar ures kosarral a kosarra tér), tehat a letoltese nem kar.
 * A RENDELES-LAPOK TILTVA MARADNAK (`order`, `rendeles-fizetese`): azok tokenes, egyszeri cimek, es a kérés a harom lapra szolt; ugyanez az erv rajuk is
 * all, ha acrobot kéri, egy sor.
 */
export const TILTOTT_SZAKASZOK = ["order", "rendeles-fizetese"] as const

export function elesTiltottUtak(orszagKodok: readonly string[]): string[] {
  return [
    ...orszagKodok.flatMap((kod) =>
      TILTOTT_SZAKASZOK.map((szakasz) => `/${kod}/${szakasz}`),
    ),
    "/api/",
  ]
}

export type RobotsHazirend = {
  /** `true` -> indexelheto; `false` -> teljes tiltas. */
  engedett: boolean
  hoszt: string | null
}

/**
 * A HOSZTNEV A KERES FEJLECEBOL JON, ES LEHET PORT IS BENNE (`localhost:8000`),
 * illetve nagybetus alak. Mind a kettot normalizaljuk, mert a lista nev szerinti:
 * egy `SHOP.ACROPORA.HU` alak kulonben csendben a tilto agra esne.
 */
export function robotsHazirend(hosztFejlec: string | null): RobotsHazirend {
  const hoszt = (hosztFejlec ?? "").trim().toLowerCase().split(":")[0] || null

  return {
    engedett:
      hoszt !== null && (ELES_HOSZTOK as readonly string[]).includes(hoszt),
    hoszt,
  }
}
