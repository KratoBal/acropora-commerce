import { localeOf } from "@lib/i18n/locale"

import { sanitizeDescription } from "./sanitize-description"

/**
 * A TUDASTAR ES A TARTALMI OLDALAK CSAK MAGYARUL LETEZNEK (d99794b8): a regi bolt blogja es Rolunk oldala magyar, a fordítás külön
 * tétel. Az angol szegmens (`en-hu`) ezert 404, nem a magyar szoveg angol keretben (az indexelt ket nyelv ne keveredjen).
 */
export function tartalomNyelvE(countryCode: string): boolean {
  return localeOf(countryCode) === "hu"
}

/**
 * A cikk torzse a megjeleniteshez: UGYANAZ a tisztito, mint a termekleirasnal (`sanitizeDescription`), a tarolt `body_html` fole meg
 * egyszer. A betolto szkript mar tisztit, de a megjelenito sosem bizik a tarolt HTML-ben (a modell kesobb mas irotol is kaphat szoveget).
 * Ures vagy csak ures cimkekbol allo torzsre `null`.
 */
export function tartalomTorzs(bodyHtml: string | null | undefined) {
  return sanitizeDescription(bodyHtml)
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
