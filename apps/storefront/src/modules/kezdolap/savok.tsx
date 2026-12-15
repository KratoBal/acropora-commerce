import { STORE_NAME } from "@lib/store"
import type { ReactNode } from "react"

import EgyediKorallok from "@modules/kezdolap/components/egyedi-korallok"
import Boltunk from "@modules/kezdolap/components/boltunk"
import HeroCsuszka from "@modules/kezdolap/components/hero-csuszka"
import KezdoEsHalado from "@modules/kezdolap/components/kezdo-es-halado"
import Markak, {
  savMarkai,
  type SavMarka,
} from "@modules/kezdolap/components/markak"
import MitKeresel from "@modules/kezdolap/components/mit-keresel"
import Szolgaltatasok from "@modules/kezdolap/components/szolgaltatasok"
import Velemenyek from "@modules/kezdolap/components/velemenyek"
import { DEFAULT_LOCALE, localeOf, type Locale } from "@lib/i18n/locale"

import { megjeleno, type BlokkKulcs } from "./blokkok"
import { kezdolapAdat, type KezdolapTartalom } from "./tartalom"

/**
 * A SAVOK SORRENDBEN, A KOZOS ALAKBAN. A valodi kezdolap es az OS elo elonezete
 * UGYANEZT a listat hasznalja; egyetlen kulonbseg az "Egyedi korallok" sav
 * csomopontja (`egyedi`): a valodi lap szerveroldalon kerdezi le a termekeket,
 * az elonezet kliensoldalon. A markak kinalata (`markaKinalat`, a bolt
 * termekkel rendelkezo markai) mindkettonel szerveroldalon jon; a sorrendet es
 * a valasztast a rekord `featured_brand_handles` listaja adja.
 */
export function savokElemei(
  tartalom: KezdolapTartalom | null,
  egyedi: ReactNode,
  markaKinalat: readonly SavMarka[] = [],
  locale: Locale = DEFAULT_LOCALE,
): ReactNode[] {
  const adat = kezdolapAdat(tartalom, locale)
  const { szoveg, minta, diak } = adat
  const tenyek = [1, 2, 3].map((n) => ({
    cim: szoveg(`hero.tenyek.${n}.cim`),
    szoveg: szoveg(`hero.tenyek.${n}.szoveg`),
    minta: minta(`hero.tenyek.${n}.cim`) || minta(`hero.tenyek.${n}.szoveg`),
  }))

  const savok: Record<BlokkKulcs, ReactNode> = {
    hero: (
      <HeroCsuszka diak={diak} tenyek={tenyek} tisztitott={adat.tisztitott} />
    ),
    "mit-keresel": <MitKeresel s={adat} />,
    "kezdo-es-halado": <KezdoEsHalado s={adat} />,
    "egyedi-korallok": egyedi,
    szolgaltatasok: <Szolgaltatasok s={adat} />,
    markak: (
      <Markak
        s={adat}
        markak={savMarkai(tartalom?.featured_brand_handles, markaKinalat)}
      />
    ),
    velemenyek: <Velemenyek s={adat} />,
    boltunk: <Boltunk s={adat} />,
  }

  return megjeleno(tartalom?.blocks).map((kulcs) => (
    <div key={kulcs} data-homepage-block={kulcs}>
      {savok[kulcs]}
    </div>
  ))
}

/**
 * A KEZDOLAP SAVJAI A REKORDBOL, SZERVEROLDALON. A sorrend es a lathatosag az
 * OS-bol jon (`blocks`, nautilus 36013): a lista sorrendje a megjelenes
 * sorrendje, a `visible: false` blokk nem rajzolodik; `null`/hiany: a terv
 * sorrendje, minden latszik. Minden blokk sajat gyokerelemen viszi a
 * `data-homepage-block` jelolot, amire az elo elonezet kattintasa es a
 * kijeloles epul. Az elo elonezet (kliensoldal) a `savokElemei`-t hasznalja.
 * A markak kinalatat a lap adja (`markaKinalat`): ez a fajl a kliens
 * elonezetbe is bekerul, adat-lekerdezest ezert nem importal.
 */
export async function KezdolapSavok({
  tartalom,
  countryCode,
  markak = [],
}: {
  tartalom: KezdolapTartalom | null
  countryCode: string
  markak?: readonly SavMarka[]
}) {
  const locale = localeOf(countryCode)
  const adat = kezdolapAdat(tartalom, locale)
  return (
    <>
      {/* the page's ONE h1 (K19 sweep: the home page had none): the shop's name, for the outline and the readers, not drawn */}
      <h1 className="sr-only">{STORE_NAME}</h1>
      {savokElemei(
        tartalom,
        <EgyediKorallok
          s={adat}
          handles={tartalom?.featured_handles ?? []}
          countryCode={countryCode}
        />,
        markak,
        locale,
      )}
    </>
  )
}
