import { Metadata } from "next"
import { notFound } from "next/navigation"

import { tartalomLista } from "@lib/data/tartalom"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { indexelhetoRobots, lapCim, openGraph } from "@lib/seo/oldal-metaadat"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { tudastarCanonical } from "@lib/util/lap-canonical"
import { tartalomNyelvE } from "@lib/util/tartalom-torzs"
import { TartalomLista } from "@modules/tartalom/tartalom-lista"

type Props = { params: Promise<{ countryCode: string }> }

/**
 * A TUDASTAR LISTAJA (`/hu/tudastar`, d99794b8: a regi bolt blogja atkoltozik a teszt kirakatra). Csak magyarul letezik: az angol
 * szegmens 404. A cikkek a `content-page` modulbol jonnek, legujabb elol.
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  if (!tartalomNyelvE(countryCode)) notFound()
  const t = translator(localeOf(countryCode))
  const cim = t("knowledge.title")
  const leiras = t("knowledge.metaDescription")
  const canonical = tudastarCanonical(countryCode)
  return {
    title: lapCim(cim),
    description: leiras,
    robots: indexelhetoRobots(),
    alternates: { canonical },
    openGraph: openGraph({ cim: lapCim(cim), leiras, url: canonical }),
  }
}

/* ISR (FE-7), mint a tobbi publikus lap: igeny szerint epul, 300 mp-ig tarolt. */
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

export default async function TudastarOldal(props: Props) {
  const { countryCode } = await props.params
  if (!tartalomNyelvE(countryCode)) notFound()
  const cikkek = await tartalomLista("ARTICLE")
  return (
    <TartalomLista
      cikkek={cikkek}
      locale={localeOf(countryCode)}
      a2={a2Aktiv(process.env)}
    />
  )
}
