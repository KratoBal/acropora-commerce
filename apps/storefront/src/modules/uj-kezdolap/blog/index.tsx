import { tartalomLista, type TartalomListaElem } from "@lib/data/tartalom"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { tartalomNyelvE } from "@lib/util/tartalom-torzs"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import TudastarKartya from "@modules/tartalom/tudastar-kartya"

import { legfrissebbCikkek } from "./cikkek"

/**
 * A NYITOOLDAL "TUDASTAR" BLOKKJA (A v2: a mockup "Blog"-ja; a boltban ez a szekcio a Tudastar, `/hu/tudastar`, ezert ez a felirat): a legfrissebb harom cikk, kep, cim, datum, bevezeto. A cikkek a bolt
 * sajat `content-pages` listajabol jonnek (a regi bolt blogja ide koltozott), nincs minta es nincs uj lista. A Tudastar csak magyarul letezik: az angol oldalon a blokk nincs. Ha a lekeres
 * most nem sikerul, vagy nincs publikalt cikk, a blokk NEM jelenik meg (a nyitooldal nem all le egy atmeneti hibatol).
 */
export default async function Blog({ countryCode }: { countryCode: string }) {
  if (!tartalomNyelvE(countryCode)) return null
  let lista: TartalomListaElem[] = []
  try {
    lista = await tartalomLista("ARTICLE")
  } catch (hiba) {
    console.error("[uj-kezdolap] a Tudástár cikkei most nem érhetők el:", hiba)
    return null
  }
  const cikkek = legfrissebbCikkek(lista)
  if (cikkek.length === 0) return null
  const t = translator(localeOf(countryCode))
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-blog"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-text text-h2 text-tk-ink">
          {t("knowledge.title")}
          <span className="ml-3 font-text text-small font-normal text-tk-muted">
            {t("ujKezdolap.blogHint")}
          </span>
        </h2>
        <LocalizedClientLink
          href="/tudastar"
          className="text-[13px] font-medium text-a2-orange-dark"
        >
          {t("ujKezdolap.blogAll")} →
        </LocalizedClientLink>
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-4 small:grid-cols-3">
        {cikkek.map((cikk) => (
          <li key={cikk.handle}>
            <TudastarKartya
              cikk={cikk}
              t={t}
              kartyaTestId="uj-blog-cikk"
              kepTestId="uj-blog-kep"
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
