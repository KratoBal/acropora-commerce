import type { TartalomListaElem } from "@lib/data/tartalom"

/**
 * A NYITOOLDAL "TUDASTAR" BLOKKJANAK CIKKEI (A v2, acrobot 71485: a blog mar a teszt kirakaton van, a legfrissebb harom bejegyzes): a publikalt cikkek kozul a legujabb `n`, a megjelenes napja
 * szerint csokkenoen. A lista a bolt valasza, mar legujabb elol; a rendezes itt azert is megvan, hogy egy sorrend-valtozas a backendben ne csusztassa el a nyitooldalt. Cim nelkuli sor kimarad
 * (nem rajzolunk cimtelen kartyat); datum nelkuli cikk a vegere kerul (a legujabb dontest a datum adja, nem a hiany).
 */
export const CIKK_DB = 3

export function legfrissebbCikkek(
  lista: readonly TartalomListaElem[],
  n: number = CIKK_DB,
): TartalomListaElem[] {
  const ido = (c: TartalomListaElem) =>
    c.published_at ? Date.parse(c.published_at) : Number.NEGATIVE_INFINITY
  return lista
    .filter((c) => c.kind === "ARTICLE" && c.title.trim() !== "")
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      const ta = Number.isNaN(ido(a.c)) ? Number.NEGATIVE_INFINITY : ido(a.c)
      const tb = Number.isNaN(ido(b.c)) ? Number.NEGATIVE_INFINITY : ido(b.c)
      return tb !== ta ? tb - ta : a.i - b.i
    })
    .slice(0, n)
    .map(({ c }) => c)
}
