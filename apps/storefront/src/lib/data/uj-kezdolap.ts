import { HttpTypes } from "@medusajs/types"

import { listCategories, listNonEmptyRootCategories } from "./categories"
import { listProducts } from "./products"
import { getRegion } from "./regions"
import { leszarmazottAzonositok } from "@lib/util/kategoria-leszarmazottak"
import {
  KONTENER_HANDLE,
  oszlopSorok,
  type OszlopKategoria,
  type OszlopSor,
} from "@modules/uj-kezdolap/kategoria-oszlop/sorok"

/**
 * AZ A V2 NYITOOLDAL ADATAI (card e9517f61; acrobot 71373). Csak olvas, a bolt nyilvanos Store API-jan at, gyorsitotarazva, mint a tobbi kezdolap-adat.
 */

/** A kategoria-oszlop sorai a valodi kategoria-fabol: a gyokerek, utana a `Termekek` kontener gyerekei, darabszammal. */
export async function kategoriaOszlop(
  countryCode: string,
): Promise<OszlopSor[]> {
  const region = await getRegion(countryCode)
  if (!region) return []
  const { gyokerek, szamok, nevek } = await listNonEmptyRootCategories(
    region.id,
  )
  const kontener = gyokerek.find((g) => g.handle === KONTENER_HANDLE)
  const gyerekek = kontener?.category_children ?? []
  const mind = gyerekek.length
    ? await listCategories({ fields: "id,parent_category_id" })
    : []
  const gyerekSzamok = await Promise.all(
    gyerekek.map(async (gyerek) => {
      const {
        response: { count },
      } = await listProducts({
        regionId: region.id,
        queryParams: {
          limit: 1,
          category_id: leszarmazottAzonositok(mind, gyerek.id),
        },
      })
      return [gyerek.id, count] as const
    }),
  )
  return oszlopSorok(
    gyokerek as unknown as OszlopKategoria[],
    new Map<string, number>([...Array.from(szamok.entries()), ...gyerekSzamok]),
    nevek,
  )
}

/** Az elo allat kategoriak gyokerei: ezekbol valogat a "Most erkezett" sor. */
export const ELOALLAT_HANDLEK = ["halak", "korallok", "gerinctelenek"] as const
export const MOST_ERKEZETT_DB = 6

/**
 * A "MOST ERKEZETT" SOR: az elo allat kategoriak legujabb termekei a LETREHOZASI datum szerint. A beerkezes napja a termekhez ma nincs kotve (az e4352fe7 kartya), ezert a sor
 * "Uj a boltban" felirattal megy, nem "Beerkezett ..." allitassal. A kategoriak a bolt gyokerei handle szerint, a hianyzo handle kimarad.
 */
export async function mostErkezett(
  countryCode: string,
): Promise<HttpTypes.StoreProduct[]> {
  const mind = await listCategories({ fields: "id,handle,parent_category_id" })
  const gyokerek = mind.filter((k) =>
    (ELOALLAT_HANDLEK as readonly string[]).includes(k.handle ?? ""),
  )
  if (gyokerek.length === 0) return []
  const azonositok = Array.from(
    new Set(gyokerek.flatMap((g) => leszarmazottAzonositok(mind, g.id))),
  )
  const {
    response: { products },
  } = await listProducts({
    countryCode,
    queryParams: {
      category_id: azonositok,
      order: "-created_at",
      limit: MOST_ERKEZETT_DB,
    },
  })
  return products
}
