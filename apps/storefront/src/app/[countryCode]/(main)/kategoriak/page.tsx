import { Metadata } from "next"

import {
  listCategories,
  listNonEmptyRootCategories,
} from "@lib/data/categories"
import { getRegion } from "@lib/data/regions"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { indexelhetoRobots, lapCim, openGraph } from "@lib/seo/oldal-metaadat"
import { kategoriaListaCanonical } from "@lib/util/lap-canonical"
import { OsszesKategoriaLap } from "@modules/categories/osszes-kategoria"
import {
  osszesKategoriaFa,
  type FaCsomopont,
  type FaKategoria,
} from "@modules/categories/osszes-kategoria/fa"

type Props = { params: Promise<{ countryCode: string }> }

/**
 * AZ "OSSZES KATEGORIA" OLDAL (`/hu/kategoriak`, card adf9ee85): a nyitolap bal kategoria-oszlopanak also sora ide visz. A bolt teljes
 * kategoria-faja a nem ures gyokerek alatt (ugyanaz a szabaly es ugyanaz a lekerdezes, mint a fejlec menujenel), mindegyik a sajat
 * kategoria-lapjara mutat. A gyorsitotar a `categories` cimket viseli, tehat az OS mentese utani urites ezt is frissiti.
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  const canonical = kategoriaListaCanonical(countryCode)
  const locale = localeOf(countryCode)
  const t = translator(locale)
  const cim = lapCim(t("categoryIndex.title"))
  const leiras = t("categoryIndex.metaDescription")
  return {
    title: cim,
    description: leiras,
    robots: indexelhetoRobots(),
    alternates: { canonical },
    openGraph: openGraph({ cim, leiras, url: canonical, locale }),
  }
}

/* ISR (FE-7), mint a markalista: igeny szerint epul, 300 mp-ig tarolt. */
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

async function kategoriaFa(countryCode: string): Promise<FaCsomopont[]> {
  const region = await getRegion(countryCode)
  if (!region) return []
  const [mind, { gyokerek, szamok, nevek }] = await Promise.all([
    listCategories({ fields: "id,name,handle,parent_category_id,rank" }),
    listNonEmptyRootCategories(region.id),
  ])
  return osszesKategoriaFa(
    mind as unknown as FaKategoria[],
    gyokerek.map((g) => g.id),
    szamok,
    nevek,
  )
}

export default async function OsszesKategoriaOldal(props: Props) {
  const { countryCode } = await props.params
  /* egy atmeneti bolti hiba ne adjon hibalapot (a markalista szabalya): ures lista es naplosor, a kovetkezo revalidalas ujra probalja */
  const fa = await kategoriaFa(countryCode).catch((hiba) => {
    console.warn("[kategoriak] a kategoria-fa nem jott meg:", hiba)
    return []
  })
  return <OsszesKategoriaLap fa={fa} countryCode={countryCode} />
}
