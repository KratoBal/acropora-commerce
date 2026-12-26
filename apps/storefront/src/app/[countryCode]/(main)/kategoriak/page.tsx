import { Metadata } from "next"

import {
  listCategories,
  listNonEmptyRootCategories,
} from "@lib/data/categories"
import { getRegion, listRegions } from "@lib/data/regions"
import { translator } from "@lib/i18n/dictionary"
import { LOCALES, localeOf, segmentFor } from "@lib/i18n/locale"
import { indexelhetoRobots, lapCim, openGraph } from "@lib/seo/oldal-metaadat"
import { kategoriaListaCanonical } from "@lib/util/lap-canonical"
import { uresKategoriak } from "@lib/util/ures-kategoriak"
import { OsszesKategoriaLap } from "@modules/categories/osszes-kategoria"
import { osszesKategoriaCsoportok } from "@modules/categories/osszes-kategoria/csoportok"
import type { KategoriaCsoport } from "@modules/categories/osszes-kategoria/csoportok"
import {
  osszesKategoriaFa,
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

/*
  ISR (FE-7), mint a markalista: igeny szerint epul, 300 mp-ig tarolt. A HIBA TOVABBMEGY (card a0f0f728): egy elkapott hiba ures lapot
  tarolna ot percre a jo helyere; a tovabbdobott hibanal a Next az utolso jo lapot adja. Ha meg nincs: ez az `error.tsx`, ha csak a lap
  olvasasa hibazik; ha a fejlece is (ugyanaz a lista), az altalanos hibalap.
*/
export const revalidate = 300

/*
  Built with the image in both languages (card a0f0f728): a new server starts with a good page, so a failing read keeps it. The page's
  reads are done here first: if the backend does not answer, the page is left out of the image (built on demand) instead of failing it.
*/
export async function generateStaticParams() {
  try {
    const regions = await listRegions()
    const countries = (regions ?? []).flatMap(
      (r) => r.countries?.flatMap((c) => (c.iso_2 ? [c.iso_2] : [])) ?? [],
    )
    const segments = countries.flatMap((country) =>
      LOCALES.map((locale) => segmentFor(country, locale)),
    )
    await Promise.all(segments.map(kategoriaCsoportok))
    return segments.map((countryCode) => ({ countryCode }))
  } catch (error) {
    console.warn("[kategoriak] not built with the image:", error)
    return []
  }
}

async function kategoriaCsoportok(
  countryCode: string,
): Promise<KategoriaCsoport[]> {
  const region = await getRegion(countryCode)
  if (!region) return []
  const [mind, { gyokerek, szamok, nevek }] = await Promise.all([
    // a `metadata` a csempek kepehez es a menubol kivett kategoriak kiszureshez kell; ugyanaz a mezolista, mint a csempe-adaté (egy gyorsitotar-bejegyzes)
    listCategories({
      fields: "id,name,handle,parent_category_id,rank,metadata",
    }),
    listNonEmptyRootCategories(),
  ])
  const fa = osszesKategoriaFa(
    mind as unknown as FaKategoria[],
    gyokerek.map((g) => g.id),
    szamok,
    nevek,
  )
  // empty categories are left out here as in the header menu; their own page stays reachable
  return osszesKategoriaCsoportok(fa, mind, uresKategoriak(gyokerek))
}

export default async function OsszesKategoriaOldal(props: Props) {
  const { countryCode } = await props.params
  const csoportok = await kategoriaCsoportok(countryCode)
  return <OsszesKategoriaLap csoportok={csoportok} countryCode={countryCode} />
}
