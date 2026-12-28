import { Metadata } from "next"

import { szallitasiOsztalyValasz } from "@lib/data/product-shipping"
import { indexelhetoRobots, lapCim, openGraph } from "@lib/seo/oldal-metaadat"
import { fizetesCanonical } from "@lib/util/lap-canonical"
import {
  FizetesLap,
  type FizetesAdatok,
} from "@modules/lablec-oldalak/fizetes-lap"
import { fizetesMetaLeiras } from "@modules/lablec-oldalak/fizetes-modok"

type Props = { params: Promise<{ countryCode: string }> }

const CIM = "Fizetés"
/** The shop's own numbers and modes (the two classes' delivery lines, the cash-on-delivery fee, the options on offer); an unanswered request leaves them out, it never invents them. */
async function boltAdatai(): Promise<FizetesAdatok | null> {
  const [normal, nehez] = await Promise.all([
    szallitasiOsztalyValasz("NORMAL"),
    szallitasiOsztalyValasz("HEAVY"),
  ])
  if (!normal && !nehez) return null
  return {
    normal: normal?.sorok ?? null,
    nehez: nehez?.sorok ?? null,
    utanvetDijHuf: normal?.utanvetDijHuf ?? nehez?.utanvetDijHuf ?? null,
    fizetes: normal?.fizetesiSzabalyok ?? nehez?.fizetesiSzabalyok ?? null,
    vegyesKosarKartya:
      normal?.vegyesKosarKartya ?? nehez?.vegyesKosarKartya ?? null,
    // the list is of every class, so either answer holds all of it
    kinaltModok: normal?.kinaltModok ?? nehez?.kinaltModok ?? null,
  }
}

/**
 * A FIZETES OLDALA (`/hu/fizetes`, commerce-audit-p1, lablec): a lablec "Fizetés" linkje ide visz, nem a regi UNAS boltra. A szoveg-javaslat a mostani beallitasokbol (`fizetesi-tajekoztato.ts`), a dijak a bolt beallitasaibol.
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  const canonical = fizetesCanonical(countryCode)
  const LEIRAS = fizetesMetaLeiras(await boltAdatai())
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
  return <FizetesLap cim={CIM} adatok={await boltAdatai()} />
}
