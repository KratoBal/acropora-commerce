import { Metadata } from "next"

import { szallitasiOsztalyValasz } from "@lib/data/product-shipping"
import { indexelhetoRobots, lapCim, openGraph } from "@lib/seo/oldal-metaadat"
import { fizetesCanonical } from "@lib/util/lap-canonical"
import { FizetesLap } from "@modules/lablec-oldalak/fizetes-lap"

type Props = { params: Promise<{ countryCode: string }> }

const CIM = "Fizetés"
const LEIRAS =
  "Fizetési módok az Acropora webshopban: bankkártya online, utánvét futárnál, csomagponton vagy automatánál, és fizetés az üzletben személyes átvételkor."

/**
 * A FIZETES OLDALA (`/hu/fizetes`, commerce-audit-p1, lablec): a lablec "Fizetés" linkje ide visz, nem a regi UNAS boltra. A szoveg-javaslat a mostani beallitasokbol (`fizetesi-tajekoztato.ts`), a dijak a bolt beallitasaibol.
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  const canonical = fizetesCanonical(countryCode)
  return {
    title: lapCim(CIM),
    description: LEIRAS,
    robots: indexelhetoRobots(),
    alternates: { canonical },
    openGraph: openGraph({ cim: lapCim(CIM), leiras: LEIRAS, url: canonical }),
  }
}

/* ISR (FE-7), mint a tobbi publikus lap: igeny szerint epul, 300 mp-ig tarolt. */
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

export default async function FizetesOldal() {
  // the shop's own numbers (delivery fees of the two classes, the cash-on-delivery fee); an unanswered request leaves the amounts out, it never invents them
  const [normal, nehez] = await Promise.all([
    szallitasiOsztalyValasz("NORMAL"),
    szallitasiOsztalyValasz("HEAVY"),
  ])
  return (
    <FizetesLap
      cim={CIM}
      adatok={
        normal || nehez
          ? {
              normal: normal?.sorok ?? null,
              nehez: nehez?.sorok ?? null,
              utanvetDijHuf:
                normal?.utanvetDijHuf ?? nehez?.utanvetDijHuf ?? null,
              fizetes:
                normal?.fizetesiSzabalyok ?? nehez?.fizetesiSzabalyok ?? null,
              vegyesKosarKartya:
                normal?.vegyesKosarKartya ?? nehez?.vegyesKosarKartya ?? null,
            }
          : null
      }
    />
  )
}
