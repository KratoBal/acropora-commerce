/**
 * A CSOMAG-TERMEK TARTALMA A METAADATBOL (K4, card b89be7de, 2026-12-18).
 *
 * A Medusa terméknek nincs termék-termék kapcsolata, ezért a UNAS csomag-termék összetevőit az OS a `metadata` egy kulcsában
 * küldi: `medusaProductId:qty` párok, vesszővel elválasztva, a UNAS sorrendjében (pl. `prod_01ABC:1,prod_01DEF:2`).
 *
 * PÁR: acropora-os `apps/api/src/integrations/medusa/medusa-package-components.policy.ts`, `MEDUSA_PACKAGE_COMPONENTS_KEY`.
 * Két repo, közös csomag nélkül: ha a két karakterlánc eltér, a doboz CSENDBEN üres marad. Ez nem őrző, hanem CÍMZÉS: aki átnevez, tudja,
 * hol a másik fele.
 *
 * AMI A LISTÁBÓL KIMARADHAT, ÉS NEM HIBA: egy összetevő, amely még nincs a boltban (az OS kihagyta), vagy már nem publikált (a kirakat
 * nem találja). A doboz a megtalált összetevőket mutatja; ha egy sem található, nem jelenik meg.
 */
export const CSOMAG_KULCS = "unas_package_components"

/** A doboz legfeljebb ennyi összetevőt mutat (a mai legnagyobb csomag öt). */
export const CSOMAG_HATAR = 20

export interface CsomagOsszetevo {
  id: string
  qty: number
}

/**
 * A párok kiolvasása. Az elválasztók: a vessző a párok között, az UTOLSÓ kettőspont az azonosító és a darabszám között. Egy rossz alakú
 * pár (nincs darabszám, nem pozitív egész, üres azonosító, nem `prod_` kezdetű) kiesik, nem találgatunk; az ismétlődő azonosító
 * egyszer áll, az első sor számít.
 */
export function csomagOsszetevok(
  metadata: Record<string, unknown> | null | undefined,
): CsomagOsszetevo[] {
  const nyers = metadata?.[CSOMAG_KULCS]
  if (typeof nyers !== "string") return []

  const latott = new Set<string>()
  const ki: CsomagOsszetevo[] = []
  for (const darab of nyers.split(",")) {
    const i = darab.lastIndexOf(":")
    if (i <= 0) continue
    const id = darab.slice(0, i).trim()
    const qtyNyers = darab.slice(i + 1).trim()
    if (!/^prod_[A-Za-z0-9]+$/.test(id) || !/^\d{1,4}$/.test(qtyNyers)) continue
    const qty = Number(qtyNyers)
    if (qty < 1 || latott.has(id)) continue
    latott.add(id)
    ki.push({ id, qty })
    if (ki.length === CSOMAG_HATAR) break
  }
  return ki
}
