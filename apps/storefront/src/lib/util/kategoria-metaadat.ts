/**
 * A BOLTI KATEGORIA OS-BOL VETITETT METAADATA (card adf9ee85, a kategoria-kezelo). Az OS a mentes utan a kategoria `metadata`-jaba irja
 * (acropora-os `medusa-store-category-tree.ts`, `STORE_CATEGORY_METADATA_KEYS` es `_FLAGS`):
 *
 *   seo_title, seo_description, image_url, description_bottom, description_en   szoveg ("" ha nincs kitoltve)
 *   show_in_menu, homepage_side                                 logikai ertek (nem "true" szoveg)
 *
 * A lista feletti szoveg a kategoria sajat `description` mezoje, nem metaadat.
 *
 * HIANYZO METAADATNAL A MAI VISELKEDES MARAD (acrobot, atado rekord 491): egy kategoria, amire a vetites meg nem irt (a stage-en
 * 2026-12-14-en mind a 219), a menuben latszik, a nyitolap oszlopa a regi szabaly szerint epul, a lap a regi cimet es leirast kapja.
 * Ezert a ket jelzo kulon-kulon olvasando: a `show_in_menu` csak `false`-ra rejt (az OS alapertelme igen), a `homepage_side` csak
 * `true`-ra jelol (az OS alapertelme nem).
 */
export type MetaadatosKategoria = {
  metadata?: Record<string, unknown> | null
}

/** A menuben latszik: csak a kifejezett `false` rejti el. */
export function menubenLathato(k: MetaadatosKategoria): boolean {
  return k.metadata?.show_in_menu !== false
}

/** A nyitolap bal oszlopaba jelolt: csak a kifejezett `true`. */
export function nyitolapOldalt(k: MetaadatosKategoria): boolean {
  return k.metadata?.homepage_side === true
}

/** Egy szoveges metaadat-kulcs, vagy null, ha hianyzik, nem szoveg vagy ures (a vetites a kitoltetlent ""-kent irja). */
export function metaSzoveg(
  k: MetaadatosKategoria,
  kulcs:
    | "seo_title"
    | "seo_description"
    | "description_bottom"
    | "description_en"
    | "image_url",
): string | null {
  const ertek = k.metadata?.[kulcs]
  if (typeof ertek !== "string") return null
  const tiszta = ertek.trim()
  return tiszta ? tiszta : null
}

/**
 * A kategoria kepe: csak `https://` vagy a bolt sajat, `/`-rel kezdodo utja (a backend `/static/` feltoltese). Mas alak (`javascript:`,
 * `data:`, `//masik-hoszt`, `/\masik-hoszt`) nem kerul az `src`-be: az OS mezoje szabad szoveg, a kirakat nem bizza ra a bongeszot.
 */
export function kategoriaKepe(k: MetaadatosKategoria): string | null {
  const url = metaSzoveg(k, "image_url")
  if (!url) return null
  // a masodik jel se `/`, se `\`: a bongeszo a `/\masik-hoszt` alakot `//masik-hoszt`-ra normalizalja (barracuda, #1027; a #985 szabalya)
  if (url.startsWith("/") && !/^\/[/\\]/.test(url)) return url
  return /^https:\/\/[^\s/]+/i.test(url) ? url : null
}
