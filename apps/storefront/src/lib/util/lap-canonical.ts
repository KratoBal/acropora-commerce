/**
 * A TERMEKLAP, A STORE-LAP ES A FOOLDAL KANONIKUS CIME.
 *
 * A kategoria-lape kulon fajlban all (`kategoria-canonical.ts`), mert az egy
 * MERT HIBA javitasa volt (a canonical egy nem letezo lapra mutatott). Ez a
 * HAROM UJ: ezeknek a lapoknak soha nem volt canonicaljuk.
 *
 * (A fooldal 2026-09-10-en kerult ide, a masik ketto utan. A fenti mondat
 * addig "ez a ketto"-t mondott -- egy szam, ami a sajat fajljaban avult el.)
 *
 * === MIT OLD MEG, ES MIT NEM (merve 2026-09-10 a stage bolton) ===
 *
 * Vegigmertem, mi eri el ugyanazt a tartalmat tobb cimen:
 *
 *     /termek/<handle>            ATIRANYIT a /hu/... alakra
 *     /hu/termek/<handle>/        ATIRANYIT
 *     /HU/termek/<handle>         404
 *     /                             ATIRANYIT a /hu-ra
 *     ?fbclid= ?gclid= ?utm_source= ?ref=    200, UGYANAZ a tartalom, MAS cim
 *
 * Vagyis a canonical EGY dolgot old meg, amit ma semmi mas: a kovetesi
 * parameteres cimeket. Minden mas alakot atiranyitas kezel.
 *
 * Ez nem elmeleti: a bolt Facebook-hirdeteseket futtat, es minden
 * hirdetes-kattintas `?fbclid=...` alaku cimre erkezik.
 *
 * === A HANDLE KODOLVA MARAD, ES EZ A LENYEG ===
 *
 * A termeklap `generateMetadata` fuggvenye DEKODOLJA a handle-t az API-hivashoz
 * (`decodeHandleParam`). A CANONICALHOZ a NYERS, kodolt alak kell -- ugyanaz a
 * szabaly, amit a kategoria-canonical fejlece mond ki: aki ide dekodolast tesz,
 * visszahozza a ketszeres kodolas hibajat (2026-09-07). Ezert ez a fuggveny a
 * `params.handle` erteket kapja, nem a dekodoltat.
 *
 * Merve: letezik ekezetes handle
 * (`nyos-reef-putty-200g-k%C3%A9tkomponens%C5%B1-korall-ragaszt%C3%B3-fekete`).
 */
export function termeklapCanonical(
  countryCode: string,
  handle: string,
): string {
  return `/${countryCode}/termek/${handle}`
}

/**
 * A STORE-LAP KANONIKUS CIME.
 *
 * === EGY ITELET VAN BENNE, ES KIMONDOM, HOGY AZ ===
 *
 * A store-lap NEGY fajta query-parametert ismer: `page`, `sortBy`,
 * `optionValueIds` es `q`. A kerdes az, melyik marad benne a kanonikus cimben.
 *
 *     page       BENNE MARAD, ha nagyobb mint 1
 *     sortBy     kimarad
 *     optionValueIds  kimarad
 *     q          kimarad
 *
 * A `page` azert marad, mert a lapozott oldalak MAS termekeket mutatnak. Ha a
 * 2. lap az elsore mutatna kanonikusan, azt allitanank, hogy a rajta allo
 * termekek maskepp is elerhetok -- holott nem. (A rel=next/prev jelolest a
 * Google 2019-ben elejtette, es azota a lapozott lapok SAJAT MAGUKRA mutatnak.)
 *
 * A masik harom kimarad, mert azok ugyanazt a keszletet RENDEZIK vagy SZURIK:
 * a mogottuk allo termekek a szuretlen lapon is elerhetok.
 *
 * EZ ITELET, NEM MERES. Ha valaki maskepp donti el (peldaul hogy a lapozott
 * lapok se legyenek kulon kanonikusak), az ervelheto, es akkor ez a bekezdes
 * valtozik. Amit NEM szabad: eldonteni ugy, hogy a dontes nem latszik.
 */
export function storeCanonical(
  countryCode: string,
  oldal?: number | null,
): string {
  const alap = `/${countryCode}/store`
  return oldal && oldal > 1 ? `${alap}?page=${oldal}` : alap
}

/**
 * A FOOLDAL KANONIKUS CIME.
 *
 * A LEGEGYSZERUBB A HAROM KOZUL, ES EPP EZERT KELL ODAIRNI, MIERT KELL EGYALTALAN.
 *
 * A fooldalnak nincs se lapozasa, se szuroje, tehat nincs mit eldonteni benne.
 * Egyetlen duplikalo alak marad, ugyanaz, mint a masik ket lapnal: a kovetesi
 * parameteres cim.
 *
 * MERVE 2026-09-10, a stage bolton, negy alakon:
 *
 *     /hu                    200,  0 atiranyitas
 *     /hu?fbclid=abc123      200,  0 atiranyitas   <- EZ a duplikatum
 *     /hu/                   200,  1 atiranyitas a /hu-ra
 *     /                      200,  1 atiranyitas a /hu-ra
 *
 * Vagyis a per-jeles es az orszagkod nelkuli alakot atiranyitas kezeli, a
 * kovetesi parameterest semmi. A bolt Facebook-hirdeteseket futtat, es minden
 * hirdetes-kattintas `?fbclid=...` alaku cimre erkezik -- a fooldalra is.
 */
export function fooldalCanonical(countryCode: string): string {
  return `/${countryCode}`
}

/**
 * A MARKAOLDAL KANONIKUS CIME (SEO P0 PR 11, G2: `/hu/marka/{slug}`).
 *
 * A handle a marka-modul `handle` mezoje, ami az OS `Brand.slug`; a regi
 * gyujtemeny-lap (`/collections/{handle}`) ugyanerre a cimre mutat, amig a
 * marka gyujtemenykent is kint van. A kodolt alak itt is valtozatlanul marad.
 */
export function markaCanonical(countryCode: string, handle: string): string {
  return `/${countryCode}/marka/${handle}`
}

/** A TUDASTAR LISTA KANONIKUS CIME (`/hu/tudastar`, a regi blog atkoltozese, d99794b8). */
export function tudastarCanonical(countryCode: string): string {
  return `/${countryCode}/tudastar`
}

/**
 * EGY TUDASTAR CIKK KANONIKUS CIME (`/hu/tudastar/<cim>`). A handle EGY, mar kodolt utszegmens (a handle csak kisbetus ASCII es kotojel, tehat
 * a kodolas nem valtoztat rajta); a ketszeres kodolas hibaja (lasd a termeklap fejleceket) itt nem allhat elo.
 */
export function tudastarCikkCanonical(
  countryCode: string,
  handle: string,
): string {
  return `/${countryCode}/tudastar/${handle}`
}

/** EGY TARTALMI OLDAL KANONIKUS CIME (`/hu/rolunk`, `/hu/cegtortenet`, `/hu/szolgaltatasok`): az oldal handle-je az utolso szegmens. */
export function tartalmiOldalCanonical(
  countryCode: string,
  handle: string,
): string {
  return `/${countryCode}/${handle}`
}

/** AZ ELERHETOSEGEK OLDALANAK KANONIKUS CIME (`/hu/elerhetosegek`, commerce-audit-p1, P1/11). */
export function elerhetosegekCanonical(countryCode: string): string {
  return `/${countryCode}/elerhetosegek`
}

/** A SZALLITAS OLDALANAK KANONIKUS CIME (`/hu/szallitas`, commerce-audit-p1, lablec). */
export function szallitasCanonical(countryCode: string): string {
  return `/${countryCode}/szallitas`
}

/** AZ ERKEZO ALLATOK OLDALANAK KANONIKUS CIME (`/hu/erkezo-allatok`, V2.6 S4c). */
export function erkezoAllatokCanonical(countryCode: string): string {
  return `/${countryCode}/erkezo-allatok`
}

/** AZ "INDITSD EL A KOROLLOS AKVARIUMODAT" OLDAL KANONIKUS CIME (`/hu/reef-inditas`, V4.4). */
export function reefInditasCanonical(countryCode: string): string {
  return `/${countryCode}/reef-inditas`
}

/** A FIZETES OLDALANAK KANONIKUS CIME (`/hu/fizetes`, commerce-audit-p1, lablec). */
export function fizetesCanonical(countryCode: string): string {
  return `/${countryCode}/fizetes`
}

/** A KEPES VASARLOI TAJEKOZTATO KANONIKUS CIME (`/hu/jogi/kepes-tajekoztato`, commerce-audit-p1, lablec). */
export function kepesTajekoztatoCanonical(countryCode: string): string {
  return `/${countryCode}/jogi/kepes-tajekoztato`
}

/**
 * A JOGI DOKUMENTUMOK KANONIKUS CIME (`/hu/jogi/<slug>`, K9, 2026-12-21). A hat dokumentumnak (ASZF, adatkezeles, impresszum, elallas, szavatossag, suti)
 * nem volt canonicalja: a teszt kirakat atfutasa a `/hu/jogi/aszf` es a tobbi lapon nem talalt `<link rel="canonical">`-t, pedig indexelheto lapok, es
 * a kovetesi parameteres cimek (`?fbclid=`) ugyanazt a tartalmat mas cimen adjak. A slug a `JOGI_DOKUMENTUMOK` listabol jon (ASCII), nem kodolando.
 */
export function jogiCanonical(countryCode: string, slug: string): string {
  return `/${countryCode}/jogi/${slug}`
}

/** AZ "OSSZES KATEGORIA" OLDAL KANONIKUS CIME (`/hu/kategoriak`, card adf9ee85). */
export function kategoriaListaCanonical(countryCode: string): string {
  return `/${countryCode}/kategoriak`
}

/** A FORGALMAZOTT MARKAK LISTAJANAK KANONIKUS CIME (`/hu/marka`, kirakat-lablec-kep). */
export function markaListaCanonical(countryCode: string): string {
  return `/${countryCode}/marka`
}

/**
 * A VALOGATAS (SEO LANDING) KANONIKUS CIME (Balazs dontese a t9-hez:
 * `/hu/valogatas/{slug}`). A lap maga a t9 resze (nautilus); a sitemap mar
 * ebbol a fuggvenybol epiti a landing-sort, hogy a ket hely ne csuszhasson el.
 */
export function valogatasCanonical(
  countryCode: string,
  handle: string,
): string {
  return `/${countryCode}/valogatas/${handle}`
}

/** A "MI A GOND A MEDENCEDDEL?" BELEPO KANONIKUS CIME (`/hu/mi-a-gond`, V4.3). */
export function miAGondCanonical(countryCode: string, slug?: string): string {
  return slug
    ? `/${countryCode}/mi-a-gond/${slug}`
    : `/${countryCode}/mi-a-gond`
}
