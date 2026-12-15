import { getImageProps } from "next/image"

import { localeOf } from "@lib/i18n/locale"

import { sanitizeDescription } from "./sanitize-description"

/**
 * AZ ALLANDO TARTALMI OLDALAK HANDLE-JEI, EGY LISTABAN (barracuda, #941): csak ezeknek van utvonaluk (`app/[countryCode]/(main)/<handle>`),
 * catch-all nincs. A sitemap CSAK ezeket veszi fel a `PAGE` fajtabol: egy negyedik `PAGE` sor 404-es cimet hirdetne. Az uj handle-hez kell az
 * utvonal-mappa is (a spec ezt a mappakhoz meri) es az `ISMERT_LAP_SZAKASZOK` eleme. A Szolgaltatasok oldal NINCS benne: a regi cime a Rolunk oldalra
 * megy 301-gyel (acrobot, 2026-12-05).
 */
export const TARTALMI_OLDAL_HANDLE = ["rolunk", "cegtortenet"] as const

/**
 * A TUDASTAR ES A TARTALMI OLDALAK CSAK MAGYARUL LETEZNEK (d99794b8): a regi bolt blogja es Rolunk oldala magyar, a fordítás külön
 * tétel. Az angol szegmens (`en-hu`) ezert 404, nem a magyar szoveg angol keretben (az indexelt ket nyelv ne keveredjen).
 */
export function tartalomNyelvE(countryCode: string): boolean {
  return localeOf(countryCode) === "hu"
}

/**
 * A TORZS KEPEI A NEXT OPTIMALIZALOJAN AT (acrobot 66844, nautilus 66839). A tarolt torzs sima `<img>` elemeket tartalmaz, amiket a bongeszo a
 * teljes (legfeljebb 1600 px-es) fajlbol toltene be, mobilon is, es meret nelkul a lap ugralna betolteskor. A betolto a kep meretet (`width`,
 * `height`) a torzsbe irja; itt minden ilyen kep a `getImageProps`-on at `srcset`-et, `sizes`-t es lusta betoltest kap (ugyanaz az optimalizalo es
 * ugyanaz a konfiguracio, mint a termekkepeknel: a kiszolgalt szelessegeket a `next.config` adja).
 *
 * CSAK A SAJAT KEP-MAPPA KEPEIT: a Medusa hatter hostja es a `/static/` utvonal, megadott szelesseggel es magassaggal. Mas cimu kep (masik host, relativ cim) vagy meret nelkuli
 * kep valtozatlan marad, mert az optimalizalo a nem engedelyezett cimre 400-at adna (a kep ures lenne), a meret nelkulire pedig nem tud
 * `srcset`-et szamolni. Az attributumok a tisztitott kimenetbol jonnek, es ujra escape-elve kerulnek vissza.
 */
const KEP_SIZES = "(min-width: 760px) 696px, calc(100vw - 64px)"
const attr = (nev: string, ertek: string) =>
  `${nev}="${ertek
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")}"`
const dekodol = (ertek: string) =>
  ertek
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
const attributum = (tag: string, nev: string) => {
  const m = new RegExp(`\\s${nev}="([^"]*)"`, "i").exec(tag)
  return m ? dekodol(m[1]) : null
}

/**
 * AZ OPTIMALIZALHATO KEPEK HOSZTJA: UGYANAZ, MINT A `next.config` `remotePatterns`-eben (a Medusa hatter cime, csak a `/static/` utvonal). Ha a hatter cime
 * nincs megadva vagy nem cim, nincs optimalizalhato host: a kepek valtozatlanok.
 */
function kephoszt(hatterCim: string | undefined): URL | null {
  try {
    return new URL(hatterCim ?? "")
  } catch {
    return null
  }
}

export function tartalomKepekOptimalizalva(
  html: string,
  hatterCim: string | undefined = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL,
): string {
  const hoszt = kephoszt(hatterCim)
  if (!hoszt) return html
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = attributum(tag, "src")
    const szelesseg = Number(attributum(tag, "width"))
    const magassag = Number(attributum(tag, "height"))
    if (!src || !Number.isInteger(szelesseg) || szelesseg < 1) return tag
    if (!Number.isInteger(magassag) || magassag < 1) return tag
    let cim: URL
    try {
      cim = new URL(src)
    } catch {
      return tag
    }
    if (
      cim.protocol !== hoszt.protocol ||
      cim.host !== hoszt.host ||
      !cim.pathname.startsWith("/static/")
    )
      return tag
    const { props } = getImageProps({
      src,
      alt: attributum(tag, "alt") ?? "",
      width: szelesseg,
      height: magassag,
      sizes: KEP_SIZES,
    })
    return `<img ${[
      attr("src", props.src),
      props.srcSet ? attr("srcset", props.srcSet) : "",
      attr("sizes", KEP_SIZES),
      attr("alt", props.alt ?? ""),
      attr("width", String(szelesseg)),
      attr("height", String(magassag)),
      'loading="lazy"',
      'decoding="async"',
    ]
      .filter(Boolean)
      .join(" ")}>`
  })
}

/**
 * A cikk torzse a megjeleniteshez: UGYANAZ a tisztito, mint a termekleirasnal (`sanitizeDescription`), a tarolt `body_html` fole meg
 * egyszer. A betolto szkript mar tisztit, de a megjelenito sosem bizik a tarolt HTML-ben (a modell kesobb mas irotol is kaphat szoveget).
 * A tisztitas UTAN kapnak a kepek optimalizalt cimet (`tartalomKepekOptimalizalva`): a kimenet attributumait ez a fuggveny maga irja, escape-elve.
 * Ures vagy csak ures cimkekbol allo torzsre `null`.
 */
export function tartalomTorzs(bodyHtml: string | null | undefined) {
  const tiszta = sanitizeDescription(bodyHtml)
  return tiszta === null ? null : tartalomKepekOptimalizalva(tiszta)
}

/**
 * A CIKK TORZSE OLVASASHOZ (A v2, Balazs 2026-12-14: "az elso ket bekezdes csupa felkover"; Picasso 73346): a regi cikkek `<p><strong>...</strong></p>` bekezdesekkel kezdodnek (a bevezeto) es ugyanigy jelolik a kerdes-szeru
 * kozcimeket is. A tartalmat NEM irjuk at, csak a megjelenitest alakitjuk a (mar tisztitott) HTML-en:
 *  - a VEZETO csupa felkover bekezdesek (a torzs elejen, az elso nem ilyen bekezdesig, legfeljebb harom) `tartalom-bevezeto` osztalyt kapnak, felkover jel nelkul (a stilus a sablon dolga);
 *  - a KESOBBI csupa felkover bekezdes KOZCIM (`h2`), ha: rovid (legfeljebb 120 karakter), `?`-re vagy irasjel nelkul er veget (egy "Fontos: ..." / "Tipp:" / ponttal vegzodo kiemeles NEM), ES a KOVETKEZO testver nem
 *    ujabb csupa felkover bekezdes (kulonben ket kozcim kerulne egymas moge, az inkabb kiemeles);
 *  - minden mas valtozatlan.
 * A kimenet a bemenet tisztitott reszeibol all (a bekezdes belseje valtozatlanul megy at), nem keletkezik uj, nem tisztitott tartalom.
 *
 * EZ HID, NEM MEGOLDAS (Picasso 73346): a tartalom javitasa (a szerkeszto valodi cimeket ad) a hosszu tav. Ezert a darabszamot visszaadjuk (`kozcim`, `vezeto`), a sablon naplozza egy cikkre, hogy Luca / Korall lassa, mi tortent.
 */
const CSUPA_FELKOVER_ELEJEN =
  /^\s*<p>\s*<strong>((?:(?!<\/?strong>)[\s\S])*?)<\/strong>\s*<\/p>/
/** egy bekezdes (attributum nelkuli `p`) a torzs elejen; a belsejet kulon vizsgaljuk */
const BEKEZDES_ELEJEN = /^\s*<p>((?:(?!<\/p>)[\s\S])*?)<\/p>/
/** a bekezdes belseje csupa `<strong>` blokk (es `<br>`, szoveg a blokkokon kivul nincs): a regi cikkek tobbsoros felkover bevezetoje (`<p><strong>a<br>b</strong></p>`) is */
const CSUPA_FELKOVER_BELSO =
  /^(?:<strong>(?:(?!<\/?strong>)[\s\S])*?<\/strong>)+$/
const SOROKAT_ELTAVOLIT = /<br\s*\/?>|\s+/g
function csupaFelkoverBelso(belso: string): boolean {
  return CSUPA_FELKOVER_BELSO.test(belso.replace(SOROKAT_ELTAVOLIT, ""))
}
const CSUPA_FELKOVER_BARHOL =
  /<p>\s*<strong>((?:(?!<\/?strong>)[\s\S])*?)<\/strong>\s*<\/p>/g
const SZOVEG_NELKUL = /<[^>]*>/g

/** a kozcim NEM mondat-, kettospont- vagy felsorolas-vegu (a `?` es az irasjel nelkuli vege kozcim; a "Fontos:" / "Tipp:" / ponttal vegzodo kiemeles nem) */
const NEM_KOZCIM_VEGE = /[.:;!,…]$/

/** rovid (legfeljebb 120 karakter), nem mondat- / kettospont- / felsorolas-vegu szoveg: egy kozcim alakja */
function kozcimSzeru(belso: string): boolean {
  const szoveg = belso.replace(SZOVEG_NELKUL, "").trim()
  return (
    szoveg.length > 0 && szoveg.length <= 120 && !NEM_KOZCIM_VEGE.test(szoveg)
  )
}

export function tartalomTorzsOlvashato(
  tisztaHtml: string | null | undefined,
): { html: string; vezeto: number; kozcim: number } | null {
  if (!tisztaHtml) return null
  let marad = tisztaHtml
  let kimenet = ""
  let vezeto = 0
  // a torzs elejen allo csupa felkover bekezdesek: bevezeto
  while (vezeto < 3) {
    const m = BEKEZDES_ELEJEN.exec(marad)
    if (!m || !csupaFelkoverBelso(m[1])) break
    // az ELSO mindig vezeto; a tobbi csak, ha nem kozcim-szeru (rovid, `?`-re / irasjel nelkul er veget): a "Miert szukseges...?" a bevezeto utan kozcim (Picasso 73346)
    if (vezeto > 0 && kozcimSzeru(m[1])) break
    // a felkover jel nelkul, a `<br>` sortores marad (a belso szoveg valtozatlan)
    kimenet += `<p class="tartalom-bevezeto">${m[1].replace(/<\/?strong>/g, "")}</p>`
    marad = marad.slice(m[0].length)
    vezeto += 1
  }
  // a tobbi: a rovid, kerdes-vegu (vagy irasjel nelkuli) csupa felkover bekezdes kozcim, ha a kovetkezo testver nem ujabb ilyen
  let kozcim = 0
  kimenet += marad.replace(
    CSUPA_FELKOVER_BARHOL,
    (egesz: string, belso: string, hely: number) => {
      const kovetkezoIsFelkover = CSUPA_FELKOVER_ELEJEN.test(
        marad.slice(hely + egesz.length),
      )
      if (kozcimSzeru(belso) && !kovetkezoIsFelkover) {
        kozcim += 1
        return `<h2>${belso}</h2>`
      }
      return egesz
    },
  )
  return { html: kimenet, vezeto, kozcim }
}

/** A cikk datuma magyar, budapesti napra szamolva (a tarolt idopont UTC; ejfel koruli cikk ne csusszon at a masik napra). */
export function tartalomDatum(iso: string | null | undefined): string | null {
  if (!iso) return null
  const datum = new Date(iso)
  if (Number.isNaN(datum.getTime())) return null
  return new Intl.DateTimeFormat("hu-HU", {
    timeZone: "Europe/Budapest",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(datum)
}
