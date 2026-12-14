import { Metadata } from "next"
import { localeOf } from "@lib/i18n/locale"
import {
  indexelhetoRobots,
  kategoriaLeiras,
  lapCim,
  openGraph,
} from "@lib/seo/oldal-metaadat"
import { epitesiHibaMegnevezve } from "@lib/util/build-time-failure"
import { notFound } from "next/navigation"
import { kategoriaLapTorzs } from "@modules/categories/templates/kategoria-lap-torzs"

import { getCategoryByHandle, listCategories } from "@lib/data/categories"
import { listRegions } from "@lib/data/regions"
import { HttpTypes, StoreRegion } from "@medusajs/types"
import { decodeHandleParams } from "@lib/util/decode-handle-param"
import { kategoriaCanonical } from "@lib/util/kategoria-canonical"
import { metaSzoveg } from "@lib/util/kategoria-metaadat"

type Props = {
  params: Promise<{ category: string[]; countryCode: string }>
}

/**
 * Ugyanaz az ok, mint a gyujtemeny-lapnal, es ugyanaz a kezeles: a bukas marad,
 * de az uzenet megmondja, hogy a bolt nem valaszol es nem a kod a hibas.
 */

export async function generateStaticParams() {
  try {
    const product_categories = await listCategories()

    if (!product_categories) {
      return []
    }

    const countryCodes = await listRegions().then((regions: StoreRegion[]) =>
      regions?.map((r) => r.countries?.map((c) => c.iso_2)).flat(),
    )

    const categoryHandles = product_categories.map(
      (category: HttpTypes.StoreProductCategory) => category.handle,
    )

    const staticParams = countryCodes
      ?.map((countryCode: string | undefined) =>
        categoryHandles.map((handle: string) => ({
          countryCode,
          category: [handle],
        })),
      )
      .flat()

    return staticParams
  } catch (error) {
    epitesiHibaMegnevezve("kategoria", error)
  }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  try {
    const productCategory = await getCategoryByHandle(
      decodeHandleParams(params.category),
    )

    /*
      A LAP CIME A TELJES NEVET VISELI -- ES EZ MERESEN ALL, NEM OVATOSSAGON.

      A lap LATHATO reszei (morzsamenu, H1, csempek, menu) a ROVID nevet
      mutatjak: ott UT all a nev mellett, tehat a rovid alak nem valik
      ketertelmuve -- a bal szomszed adja a szulot.

      A `<title>` az EGYETLEN hely, ahol nincs ut: a bongeszo-fulon es a
      talalati listaban a nev magaban all.

      === A MERES, A BOLT MAI ADATAN (2026-09-09) ===

          kategoria                                  219
          gyerek, akinek a neveben ott a szulo rovid neve   213 / 213
          UTKOZO rovid nev                            27
          ERINTETT LAP (azonos cimet kapna)           77

      Peldaul "Aquaforest" HET kulonbozo lap rovid neve (Koralltápok,
      Haleledelek, Aminosavak es vitaminok, ...). Rovid cimmel mind a het lap
      cime azonos lenne: `Aquaforest | Acropora`.

      A 77 NEM veletlen szam: Balazs 2026-09-04-i dontese pontosan ennyi
      UTKOZO kategoriarol szol, amelyik a szulot A NEVEBEN tartja meg. A
      dontes tehat az ADATBAN oldja fel az utkozest -- de az a betoltes MEG
      NEM FUTOTT LE, es addig a rovid cim 77 lapon utkozne.

      Ezert a cim a teljes nevet viseli. Amikor a betoltes lefut, a 142 egyedi
      kategoria neve MAR rovid lesz, tehat ez a sor MAGATOL a rovid alakot
      adja -- es a 77 utkozo megtartja a megkulonbozteto szulot. Nem kell
      visszaterni ide.
    */
    /*
      A KATEGORIA-KEZELO SEO MEZOI (card adf9ee85): ha az OS-ben kitoltottek, a `seo_title` a teljes cim (mint a marka- es a
      valogatas-lapnal: a bolt nevet a szerkeszto irja bele, ha akarja), a `seo_description` a leiras. Hianyukban a fenti szabaly.
    */
    const title =
      metaSzoveg(productCategory, "seo_title") ?? lapCim(productCategory.name)
    const locale = localeOf(params.countryCode)
    const description = kategoriaLeiras(
      productCategory.name,
      metaSzoveg(productCategory, "seo_description") ??
        productCategory.description,
      locale,
    )
    const canonical = kategoriaCanonical(params.countryCode, params.category)

    return {
      title,
      description,
      robots: indexelhetoRobots(),
      alternates: { canonical },
      openGraph: openGraph({
        cim: title,
        leiras: description,
        url: canonical,
        locale,
      }),
    }
  } catch {
    notFound()
  }
}

/*
 * FE-7 3. resz: az alaplap nem olvas `searchParams`-t, tehat ISR. A `?page`
 * es a szurok belso utra mennek (`belso-utvonalak.js`); a torzs kozos
 * (`kategoria-lap-torzs.tsx`).
 */
export const revalidate = 300

export default async function CategoryPage(props: Props) {
  return kategoriaLapTorzs(await props.params, {})
}
