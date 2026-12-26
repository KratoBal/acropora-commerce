import type { HttpTypes } from "@medusajs/types"

import { menubenLathato } from "@lib/util/kategoria-metaadat"

import {
  kategoriaCsempek,
  type Csempe,
} from "../templates/commerce/kategoria-csempek.data"

import type { FaCsomopont } from "./fa"

export type KategoriaCsoport = {
  gyoker: FaCsomopont
  /** A gyoker kozvetlen gyerekei csempekent (kep, nev, a rahuzas listaja); ures, ha nincs gyereke. */
  csempek: Csempe[]
}

/**
 * AZ "OSSZES KATEGORIA" OLDAL CSOPORTJAI (Balazs 2026-12-15, "nekem igy jon be"): minden nem ures gyokernek a kozvetlen gyerekei UGYANAZOKKAL a csempekkel, mint a kategoria-lapon (`kategoriaCsempek`: a kategoria sajat kepe, vagy a reszfa
 * elso keszleten levo termekenek fotoja; a rahuzott lista a csempe sajat gyerekei). A menubol kivett (`show_in_menu: false`) kategoria itt sem latszik, ugyanaz a szabaly, mint a kategoria-lapon. A fa `FaCsomopont`-jai nem hordoznak
 * metaadatot, ezert a kategoria a teljes listabol jon azonosito szerint.
 */
export async function osszesKategoriaCsoportok(
  fa: readonly FaCsomopont[],
  mind: readonly HttpTypes.StoreProductCategory[],
  /** categories without a product: no tile and no line in a tile's list, their own page stays */
  uresek: ReadonlySet<string> = new Set(),
): Promise<KategoriaCsoport[]> {
  const szerintId = new Map(mind.map((k) => [k.id, k]))
  return Promise.all(
    fa.map(async (gyoker) => {
      const gyerekek = gyoker.gyerekek.flatMap((gyerek) => {
        const kategoria = szerintId.get(gyerek.id)
        return kategoria &&
          menubenLathato(kategoria) &&
          !uresek.has(kategoria.id)
          ? [{ kategoria, nev: gyerek.nev }]
          : []
      })
      return {
        gyoker,
        csempek: await kategoriaCsempek(gyerekek, uresek),
      }
    }),
  )
}
