import { Metadata } from "next"

import { szallitasiOsztalyValasz } from "@lib/data/product-shipping"
import { indexelhetoRobots, lapCim, openGraph } from "@lib/seo/oldal-metaadat"
import { szallitasCanonical } from "@lib/util/lap-canonical"
import { SzallitasLap } from "@modules/lablec-oldalak/szallitas-lap"

type Props = { params: Promise<{ countryCode: string }> }

const CIM = "Szállítás"
/** The page's search description names the carriers the shop offers now; an unanswered shop leaves them all in, as the page does. */
const leiras = (modok: readonly string[] | null | undefined) => {
  const van = (...m: string[]) => !modok || m.some((x) => modok.includes(x))
  const gls = [
    van("GLS_HOME", "GLS_HEAVY_HOME") ? "házhozszállítás" : null,
    van("GLS_POINT", "GLS_HEAVY_POINT") ? "csomagpont" : null,
  ].filter(Boolean)
  const futarok = [
    gls.length ? `GLS ${gls.join(" és ")}` : null,
    van("FOXPOST") ? "Foxpost automata" : null,
    van("MPL_HOME", "MPL_POSTAPONT") ? "MPL" : null,
  ].filter(Boolean)
  return `Az Acropora webshop szállítási módjai és költségei: ${futarok.length ? `${futarok.join(", ")}, valamint ` : ""}személyes átvétel az üzletben.`
}

/**
 * A SZALLITAS OLDALA (`/hu/szallitas`, commerce-audit-p1, lablec): a lablec "Szállítás" linkje ide visz, nem a regi UNAS boltra. A szoveg a regi bolt oldalaé (`regi-bolt-szovegek.ts`).
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  const canonical = szallitasCanonical(countryCode)
  const LEIRAS = leiras((await szallitasiOsztalyValasz("NORMAL"))?.kinaltModok)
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

export default async function SzallitasOldal() {
  // the two classes together: a fee line of either is a mode of this page; one unanswered class would hide its modes, so then the page states nothing
  const [normal, nehez] = await Promise.all([
    szallitasiOsztalyValasz("NORMAL"),
    szallitasiOsztalyValasz("HEAVY"),
  ])
  return (
    <SzallitasLap
      cim={CIM}
      adatok={
        normal && nehez
          ? {
              sorok: [...normal.sorok, ...nehez.sorok],
              modok: normal.kinaltModok,
            }
          : null
      }
    />
  )
}
