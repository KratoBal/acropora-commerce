import { HttpTypes } from "@medusajs/types"

import type { Key } from "@lib/i18n/dictionary"
import { getProductPrice } from "@lib/util/get-product-price"
import { anyVariantPurchasable } from "@modules/products/components/stock-state/availability"
import {
  csempeKategoriak,
  type CsempeMeghatarozas,
} from "@modules/uj-kezdolap/vasarlasi-cel/csempek"
import type { MegnezettKartya } from "./uj-kezdolap-megnezett"

import { listCategories, listNonEmptyRootCategories } from "./categories"
import { listProducts } from "./products"
import { getRegion } from "./regions"
import { katalogusSzerkezet } from "@lib/szerver/katalogus-szerkezet"
import { shopDay } from "@lib/util/livestock-arrival"
import { TERMEKLISTA_MEZOK } from "@lib/util/termeklista-mezok"
import { leszarmazottAzonositok } from "@lib/util/kategoria-leszarmazottak"
import {
  mostErkezettValogatas,
  type Jelolt,
} from "@modules/uj-kezdolap/most-erkezett/valogatas"
import {
  jeloltOszlopKategoriak,
  jeloltOszlopSorok,
  KONTENER_HANDLE,
  oszlopSorok,
  type JeloltKategoria,
  type OszlopKategoria,
  type OszlopSor,
} from "@modules/uj-kezdolap/kategoria-oszlop/sorok"
import { megjelenitendoNevek } from "@lib/util/kategoria-fa"
import { nyitolapOldalt } from "@lib/util/kategoria-metaadat"

/**
 * AZ A V2 NYITOOLDAL ADATAI (card e9517f61; acrobot 71373). Csak olvas, a bolt nyilvanos Store API-jan at, gyorsitotarazva, mint a tobbi kezdolap-adat.
 */

/**
 * A kategoria-oszlop sorai a valodi kategoria-fabol, darabszammal. Ha az OS kategoria-kezeloje legalabb egy kategoriat "Nyitolapon oldalt"
 * jelolt (`homepage_side`), az oszlop a jeloltekbol all (barmely szintrol, a fa sorrendjeben); ha egyet sem, a regi szabaly: a gyokerek,
 * utana a `Termekek` kontener gyerekei. A darabszam mindket esetben a teljes reszfara ertendo.
 */
export async function kategoriaOszlop(
  countryCode: string,
): Promise<OszlopSor[]> {
  const region = await getRegion(countryCode)
  if (!region) return []
  const lapos = (await listCategories({
    fields: "id,name,handle,parent_category_id,rank,metadata",
  })) as unknown as JeloltKategoria[]
  const szerkezet = await katalogusSzerkezet()
  // a reszfa a fenti lapos listabol (azonosito es szulo): nem kell kulon lekeres
  const darab = (id: string) =>
    szerkezet.darab(leszarmazottAzonositok(lapos, id))
  const jeloltek = jeloltOszlopKategoriak(lapos, nyitolapOldalt)
  if (jeloltek.length > 0) {
    return jeloltOszlopSorok(
      jeloltek,
      new Map(jeloltek.map((k) => [k.id, darab(k.id)])),
      megjelenitendoNevek(lapos),
    )
  }
  const { gyokerek, szamok, nevek } = await listNonEmptyRootCategories()
  const kontener = gyokerek.find((g) => g.handle === KONTENER_HANDLE)
  const gyerekek = kontener?.category_children ?? []
  const gyerekSzamok = gyerekek.map(
    (gyerek) => [gyerek.id, darab(gyerek.id)] as const,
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
 *
 * THE LEAN PAGES ARE ASKED FOR TOGETHER: the structure in memory already knows how many there are. After an emptying every request waits its
 * turn at the shop, so each one that waits for the previous answer queues again; one after the other they made the homepage the slowest page
 * (measured 2026-12-23: 6.5 s at 3 page views a second, 0.55 s alone). A stale count costs one more round, never a missing product.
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
  const lapotKer = async (lap: number) =>
    (
      await listProducts({
        pageParam: lap,
        countryCode,
        queryParams: {
          category_id: azonositok,
          limit: KOR_LAP,
          fields: SZUK_MEZOK,
        },
      })
    ).response
  const varhato =
    (await katalogusSzerkezet().catch(() => null))?.darab(azonositok) ?? 0
  const szuk: Jelolt[] = []
  let kesz = 0
  let osszesen = Number.POSITIVE_INFINITY
  let egyszerre = Math.max(Math.ceil(varhato / KOR_LAP), 1)
  while (szuk.length < osszesen && kesz < KOR_LAPOK_FELSO_HATARA) {
    const eddig = kesz
    kesz = Math.min(eddig + egyszerre, KOR_LAPOK_FELSO_HATARA)
    const valaszok = await Promise.all(
      Array.from({ length: kesz - eddig }, (_, i) => lapotKer(eddig + i + 1)),
    )
    szuk.push(...valaszok.flatMap((v) => v.products as unknown as Jelolt[]))
    const utolso = valaszok[valaszok.length - 1]!
    osszesen = utolso.products.length === 0 ? szuk.length : utolso.count
    egyszerre = 1
  }
  // a felso hatar elerese NEM csendes vagas: a fennmarado elo termekek rendezes nelkul kimaradnak, ezt a naplo megmondja
  if (szuk.length < osszesen)
    console.warn(
      `[uj-kezdolap] a "Most érkezett" sor lekérése elérte a felső határt (${KOR_LAPOK_FELSO_HATARA * KOR_LAP} termék): a többi élő termék kimarad. Összesen ${osszesen}.`,
    )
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

export type VasarlasiCelCsempe = {
  kulcs: CsempeMeghatarozas["kulcs"]
  felirat: Key
  /** The category's handle: the tile leads to `/categories/{handle}`. */
  handle: string
  kep: string
}

/**
 * THE "VASARLASI CEL SZERINT" TILES (card e9517f61): each of the six goals matched to a category of the shop's own tree by name (`csempek.ts`), with the photo of
 * the first product of that category's subtree that has one. A tile without a category or without a photo is left out; no category at all: an empty list (the row is
 * absent).
 */
export async function vasarlasiCel(): Promise<VasarlasiCelCsempe[]> {
  const mind = await listCategories({
    fields: "id,name,handle,parent_category_id",
  })
  const talalatok = csempeKategoriak(mind)
  const szerkezet = await katalogusSzerkezet()
  return talalatok.flatMap(({ csempe, kategoria }) => {
    const kep = szerkezet.elsoKep(leszarmazottAzonositok(mind, kategoria.id))
    return kep
      ? [
          {
            kulcs: csempe.kulcs,
            felirat: csempe.felirat,
            handle: kategoria.handle,
            kep,
          },
        ]
      : []
  })
}

const VALOGATAS_MERET = 18
const VALOGATAS_KOR = 60

/**
 * THE POOL OF THE "NEKED VALOGATTUK" ROW (Balázs 2026-12-13 19:00 UTC: "szerintem random kivalasztott termekek jelenjenek meg"): sellable, in-stock products with
 * a photo, in a RANDOM order, at most eighteen. The page is cached for five minutes, so the visitor's browser picks its own six from these on arrival (`mert-ezt-nezted`);
 * this only offers a varied, shuffled pool.
 */
export async function veletlenValogatas(
  countryCode: string,
): Promise<MegnezettKartya[]> {
  // a livestock photo FILLS its card (cover), like the "Most erkezett" row (Picasso 72215); a packshot shows whole (contain)
  const mind = await listCategories({ fields: "id,handle,parent_category_id" })
  const eloKategoriak = mind
    .filter((k) =>
      (ELOALLAT_HANDLEK as readonly string[]).includes(k.handle ?? ""),
    )
    .flatMap((g) => leszarmazottAzonositok(mind, g.id))
  // the row does not depend on it: without the structure every photo shows whole
  const eloTermekek =
    (await katalogusSzerkezet().catch(() => null))?.termekIdk(eloKategoriak) ??
    new Set<string>()
  const {
    response: { products },
  } = await listProducts({
    countryCode,
    queryParams: { limit: VALOGATAS_KOR, fields: TERMEKLISTA_MEZOK },
  })
  const jok = products.filter(
    (p) => !!p.handle && !!p.thumbnail && anyVariantPurchasable(p),
  )
  for (let i = jok.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[jok[i], jok[j]] = [jok[j]!, jok[i]!]
  }
  return jok.slice(0, VALOGATAS_MERET).map((p) => ({
    id: p.id,
    handle: p.handle as string,
    title: p.title ?? "",
    thumbnail: p.thumbnail ?? null,
    ar: getProductPrice({ product: p }).cheapestPrice?.calculated_price ?? null,
    eloAllat: eloTermekek.has(p.id),
  }))
}
