import { HttpTypes } from "@medusajs/types"

import { listCategories, listNonEmptyRootCategories } from "./categories"
import { listProducts } from "./products"
import { getRegion } from "./regions"
import { shopDay } from "@lib/util/livestock-arrival"
import { leszarmazottAzonositok } from "@lib/util/kategoria-leszarmazottak"
import {
  mostErkezettValogatas,
  type Jelolt,
} from "@modules/uj-kezdolap/most-erkezett/valogatas"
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
const KOR_LAP = 100
const KOR_LAPOK_FELSO_HATARA = 5
/** A szuk lekeres mezoi: a kivalasztashoz kell (datum, metaadat) es a megvehetoseghez (valtozat-keszlet); a teljes adat csak a kivalasztottaknak. */
export const SZUK_MEZOK =
  "id,created_at,metadata,variants.id,variants.manage_inventory,variants.allow_backorder,+variants.inventory_quantity"

export type ErkezettTermek = {
  termek: HttpTypes.StoreProduct
  /** a beerkezes napja (`YYYY-MM-DD`), vagy null: a sor a letrehozasi datumbol jon */
  erkezett: string | null
}

/**
 * A "MOST ERKEZETT" SOR (A v2): az elo allat kategoriak termekei kozul a legfrissebb hat. A valogatas a `valogatas.ts` tiszta szabalya (a beerkezes napjat az OS a `livestock_arrived`
 * metaadat-kulcsra irja; amig egyetlen termeken sincs, a letrehozasi datum). ELOSZOR SZUK LEKERES (csak azonosito, datum, metaadat), hogy a ~160 elo termek teljes adata ne lepje tul a
 * Next gyorsitotar-hatarat; CSAK a kivalasztott hat kapja meg a teljes mezoket.
 */
export async function mostErkezett(
  countryCode: string,
  ma: string = shopDay(),
): Promise<ErkezettTermek[]> {
  const mind = await listCategories({ fields: "id,handle,parent_category_id" })
  const gyokerek = mind.filter((k) =>
    (ELOALLAT_HANDLEK as readonly string[]).includes(k.handle ?? ""),
  )
  if (gyokerek.length === 0) return []
  const azonositok = Array.from(
    new Set(gyokerek.flatMap((g) => leszarmazottAzonositok(mind, g.id))),
  )
  const szuk: Jelolt[] = []
  for (let lap = 1; lap <= KOR_LAPOK_FELSO_HATARA; lap++) {
    const {
      response: { products, count },
    } = await listProducts({
      pageParam: lap,
      countryCode,
      queryParams: {
        category_id: azonositok,
        limit: KOR_LAP,
        fields: SZUK_MEZOK,
      },
    })
    szuk.push(...(products as unknown as Jelolt[]))
    if (szuk.length >= count || products.length === 0) break
    // a felso hatar elerese NEM csendes vagas: a fennmarado elo termekek rendezes nelkul kimaradnak, ezt a naplo megmondja
    if (lap === KOR_LAPOK_FELSO_HATARA)
      console.warn(
        `[uj-kezdolap] a "Most érkezett" sor lekérése elérte a felső határt (${KOR_LAPOK_FELSO_HATARA * KOR_LAP} termék): a többi élő termék kimarad. Összesen ${count}.`,
      )
  }
  const kivalasztott = mostErkezettValogatas(szuk, ma)
  if (kivalasztott.length === 0) return []
  const {
    response: { products },
  } = await listProducts({
    countryCode,
    queryParams: {
      id: kivalasztott.map((k) => k.id),
      limit: kivalasztott.length,
    },
  })
  const teljes = new Map(products.map((p) => [p.id, p]))
  return kivalasztott.flatMap((k) => {
    const termek = teljes.get(k.id)
    return termek ? [{ termek, erkezett: k.erkezett }] : []
  })
}
