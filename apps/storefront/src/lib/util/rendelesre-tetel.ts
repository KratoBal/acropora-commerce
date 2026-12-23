/**
 * VAN-E A KOSARBAN OLYAN TETEL, AMI CSAK RENDELESRE JON (kartya 4941322a, acrobot 79268 es a kartya iranya, 2026-12-23).
 *
 * Utanrendelheto tetelbol tobbet kertek, mint amennyi keszleten van: a szallitasi modok fix "1-2 munkanap" igerete erre nem
 * igaz (a bolt ilyenkor a beerkezes utan jelentkezik, Balazs dontese). Az egyedi peldany (`allow_backorder = false`) es a
 * nem keszletkezelt valtozat nem szamit; ha a keszlet szama nem jott meg, nem allitjuk, hogy nincs.
 */
export type RendelesreValtozat = {
  id: string
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  inventory_quantity?: number | null
}

export function varRendelesreTetel(
  tetelek: readonly { variant_id?: string | null; quantity: number }[],
  valtozatok: readonly RendelesreValtozat[],
): boolean {
  const kert = new Map<string, number>()
  for (const tetel of tetelek)
    if (tetel.variant_id)
      kert.set(
        tetel.variant_id,
        (kert.get(tetel.variant_id) ?? 0) + tetel.quantity,
      )
  return valtozatok.some(
    (v) =>
      v.manage_inventory !== false &&
      v.allow_backorder === true &&
      typeof v.inventory_quantity === "number" &&
      v.inventory_quantity < (kert.get(v.id) ?? 0),
  )
}
