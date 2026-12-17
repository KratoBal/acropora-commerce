/**
 * A KOSAR TARTALMANAK UJJLENYOMATA (Balazs 2026-12-17 07:48, acrobot 75794: "kitoroltem a termeket a kosarbol es ujat raktam be es megint a foxpost van kivalasztva automatikusan"). A vevo szallitasi
 * valasztasa (megerosites, kosar lapi elovalasztas) a KOSAR EGY TARTALMANAK szol: ha a tetelek valtoznak (torles, uj termek, darabszam), a korabbi valasztas nem az uj kosarra szolt, es nem jelolheto ki
 * a vevo helyett. A kosar azonositoja ehhez kevés: a kosar ugyanaz marad. A DIJSOR (utanveti kezelesi dij, `acropora_line_item_kind: fee`) nem tartozik bele: a fizetesi mod valasztasa teszi a kosarra,
 * es a szallitasi valasztast nem erintheti (kulonben a fizetesi lepes visszadobna a szallitasira). Egy tetel az azonositojaval es a darabszamaval szerepel, sorrendtol fuggetlenul.
 */
type Tetel = {
  id?: string | null
  quantity?: number | null
  metadata?: Record<string, unknown> | null
}

export function kosarTetelUjjlenyomat(
  tetelek: readonly Tetel[] | null | undefined,
): string {
  return (tetelek ?? [])
    .filter((t) => t.metadata?.acropora_line_item_kind !== "fee")
    .map((t) => `${t.id ?? ""}:${t.quantity ?? 0}`)
    .sort()
    .join("|")
}
