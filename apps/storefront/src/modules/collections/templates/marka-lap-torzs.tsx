import { notFound } from "next/navigation"

import { markaHandleAlapjan } from "@lib/data/brands"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import MarkaSablon from "@modules/marka/sablon/marka-sablon"
import { markaCsempek } from "@modules/marka/sablon/adat"
import { sablonVan } from "@modules/marka/sablon/tiszta"
import { getCollectionByHandle } from "@lib/data/collections"
import { decodeHandleParam } from "@lib/util/decode-handle-param"
import { parseOptionValueIds } from "@lib/util/product-option-filters"
import CollectionTemplate from "@modules/collections/templates"
import { listProducts } from "@lib/data/products"
import { LAP_MERET } from "@lib/util/lap-meret"
import { csakLapszam, lapszamLetezik } from "@lib/util/lapszam"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import JsonLd from "@modules/common/components/json-ld"
import { markaLd, morzsaLd } from "@lib/seo/strukturalt-adat"
import { markaCanonical } from "@lib/util/lap-canonical"
import { getBaseURL } from "@lib/util/env"

/**
 * A MARKA- (GYUJTEMENY-) LAP TORZSE, HAROM UTNAK (FE-7 3. resz). Ugyanaz a
 * felosztas, mint a kategoria-lapnal (`kategoria-lap-torzs.tsx`): az alaplap
 * es a `_p/N` ISR, a `_szurt` dinamikus, es a torzs csak azt olvassa, amit kap.
 */
export type MarkaKeres = Record<string, string | string[] | undefined> & {
  page?: string
  sortBy?: SortOptions
  optionValueIds?: string | string[]
}

export async function markaLapTorzs(
  params: { handle: string; countryCode: string },
  searchParams: MarkaKeres,
  /**
   * Igaz a markaoldalaknal (`/marka/{handle}`): a handle a MARKA handle-je, a
   * gyujtemenyt a marka-modul parositasa adja meg. A regi gyujtemeny-utnal
   * (`/collections/{handle}`) a handle maga a gyujtemenye.
   */
  markaHandle = false,
) {
  const { sortBy, page } = searchParams
  const optionValueIds = parseOptionValueIds(searchParams)

  const handle = decodeHandleParam(params.handle)
  /*
    A MARKAOLDAL A GYUJTEMENYT AZ OS-AZONOSITON KERESI, NEM A HANDLE-EN (merve
    2026-10-30, teszt kirakat): az `aquamedic` marka gyujtemenye `aqua-medic`
    handle-t visel, mert a gyujtemeny a slug-csere elott jott letre. A
    kapcsolat hianyaban (regi hatter, nincs parositas) marad a handle.
  */
  const marka = markaHandle ? await markaHandleAlapjan(handle) : null
  const gyujtemenyHandle = markaHandle
    ? (marka?.collection_handle ?? handle)
    : handle
  const collection = await getCollectionByHandle(gyujtemenyHandle)

  if (!collection) {
    notFound()
  }

  /*
    A MARKAOLDAL MORZSAMENUJENEK JSON-LD-JE (nautilus audit S14, 2026-12-16): ugyanaz a ket elem, mint a lapon latszo "Markak / <marka>"
    (a sablonos oldalon a marka neve, a sablon nelkulin a gyujtemeny cime), tehat a strukturalt adat nem mond mast, mint a lap. A
    "Markak" a markalistara mutat (`/marka`). Csak a markaoldalon (`/marka/<handle>`), a regi gyujtemeny-uton nem.
  */
  const t = await vevoiForditas(localeOf(params.countryCode))
  // az utolso elem a lapon latszo nev; ha nincs neve, nincs morzsa (egy ures nev nem BreadcrumbList elem)
  const markaNev = marka && sablonVan(marka) ? marka.name : collection.title
  const morzsa =
    markaHandle && marka && markaNev
      ? morzsaLd([
          {
            nev: t("category.brands"),
            url: `${getBaseURL()}/${params.countryCode}/marka`,
          },
          { nev: markaNev },
        ])
      : null
  // a markaoldal `Brand` elemet is kap (K22): sameAs a gyarto weboldala; weboldal nelkul vagy nem tiszta https cimmel nincs blokk. A regi gyujtemeny-uton nincs `marka` (null), tehat blokk sincs
  const markaAdat = marka
    ? markaLd({
        nev: markaNev,
        url: `${getBaseURL()}${markaCanonical(params.countryCode, params.handle)}`,
        weboldal: marka.website_url,
      })
    : null

  // a nem letezo lapszam 404 (`lapszam.ts`); a lista 18-as lapokat mutat
  const lap = csakLapszam(searchParams)
  if (lap !== null) {
    const darab = await listProducts({
      countryCode: params.countryCode,
      queryParams: { collection_id: [collection.id], limit: 1 },
    }).then(({ response }) => response.count)
    if (!lapszamLetezik(lap, darab, LAP_MERET)) notFound()
  }

  /*
    A MARKAOLDAL SABLON (card 15b5ad54): ha a markanak van sablon-mezoje, a hero, a tenyek, a bemutato, a kategoria-csempek es a "Kerdezz tolunk" sav koze agyazva all a KOZOS termeklista (ugyanaz a lista-lap, beagyazva). Amelyik markanak
    nincs, annak az oldala valtozatlan.
  */
  if (marka && sablonVan(marka)) {
    /*
      A KATEGORIA-SZURO (`?kategoria=<handle>`): CSAK a marka egyik csempe-kategoriaja lehet (egy kitalalt handle nem szur, az oldal a teljes lista, noindex a szurt utrol); a csempek ilyenkor is kellenek (a chipek), a lapozott
      lapokon viszont nem (a hero es a tobbi csak az elso lapon van).
    */
    const kategoriaKeres =
      typeof searchParams.kategoria === "string"
        ? searchParams.kategoria.trim()
        : ""
    const csempek =
      (lap === null && !page) || kategoriaKeres
        ? await markaCsempek(marka, collection.id, params.countryCode)
        : []
    const aktiv = kategoriaKeres
      ? csempek.find((csempe) => csempe.handle === kategoriaKeres)
      : undefined
    // a tenyek "<szam> termék" sora az ELO darabszam (K22): ugyanaz a szam, amit a lista mutat; hiba eseten a begepelt szoveg marad
    let termekDb: number | null = null
    try {
      const { response } = await listProducts({
        countryCode: params.countryCode,
        queryParams: { collection_id: [collection.id], limit: 1 },
      })
      termekDb = response.count
    } catch {
      termekDb = null
    }
    return (
      <>
        <JsonLd adat={morzsa} />
        <MarkaSablon
          marka={marka}
          t={t}
          csempek={csempek}
          termekDb={termekDb}
          aktivKategoria={aktiv?.handle ?? null}
        >
          <CollectionTemplate
            collection={collection}
            page={page}
            sortBy={sortBy}
            countryCode={params.countryCode}
            optionValueIds={optionValueIds}
            beagyazott
            cimSzoveg={t("brandPage.productsTitle")}
            kategoriaId={aktiv?.id}
            kategoriaHandle={aktiv?.handle}
          />
        </MarkaSablon>
        <JsonLd adat={markaAdat} />
      </>
    )
  }

  return (
    <>
      <JsonLd adat={morzsa} />
      <CollectionTemplate
        collection={collection}
        page={page}
        sortBy={sortBy}
        countryCode={params.countryCode}
        optionValueIds={optionValueIds}
      />
      <JsonLd adat={markaAdat} />
    </>
  )
}
