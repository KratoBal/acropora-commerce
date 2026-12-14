import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import type { FaCsomopont } from "./fa"

const kategoriaUt = (c: FaCsomopont) =>
  `/categories/${encodeURIComponent(c.handle)}`

/** A harmadik szinttol lefele: behuzott, beagyazott lista, minden szint a kategoria-lapjara mutat. */
function MelyLista({ csomopontok }: { csomopontok: readonly FaCsomopont[] }) {
  if (csomopontok.length === 0) return null
  return (
    <ul className="mt-1 flex flex-col gap-1 border-l border-a2-line pl-3">
      {csomopontok.map((c) => (
        <li key={c.id}>
          <LocalizedClientLink
            href={kategoriaUt(c)}
            className="text-[14px] leading-[22px] text-a2-slate hover:text-a2-ink"
          >
            {c.nev}
          </LocalizedClientLink>
          <MelyLista csomopontok={c.gyerekek} />
        </li>
      ))}
    </ul>
  )
}

/**
 * AZ "OSSZES KATEGORIA" OLDAL (card adf9ee85; a nyitolap bal oszlopanak also sora ide visz). A bolt teljes kategoria-faja, a nem ures
 * gyokerek szerint csoportositva: a gyoker a szakasz cime (a termekszamaval), alatta a gyerekei egy-egy blokkban, a melyebb szintek
 * beagyazva. Az A v2 szinei, mint a fejlec es a nyitolap; amig nincs kategoria, egy mondat mondja meg, nem egy ures racs.
 */
export function OsszesKategoriaLap({
  fa,
  countryCode = "hu",
}: {
  fa: readonly FaCsomopont[]
  countryCode?: string
}) {
  const t = translator(localeOf(countryCode))
  return (
    <div
      className="bg-white font-acr-sans text-a2-ink"
      data-testid="osszes-kategoria-lap"
    >
      <nav
        aria-label={t("categoryIndex.breadcrumbLabel")}
        className="mx-auto flex min-h-[40px] max-w-[1440px] items-center px-4 small:px-16"
      >
        <ol className="flex flex-wrap items-center gap-x-2 text-[12px] leading-[18px] text-a2-slate">
          <li aria-current="page">{t("categoryIndex.crumb")}</li>
        </ol>
      </nav>
      <header className="mx-auto max-w-[1440px] px-4 pb-4 pt-2 small:px-16">
        <h1 className="text-[26px] font-bold leading-[34px] small:text-[30px]">
          {t("categoryIndex.title")}
        </h1>
      </header>
      {fa.length === 0 ? (
        <div className="mx-auto max-w-[1440px] px-4 pb-16 pt-4 small:px-16">
          <p
            className="text-[14px] text-a2-slate"
            data-testid="osszes-kategoria-ures"
          >
            {t("categoryIndex.empty")}
          </p>
        </div>
      ) : (
        <div className="mx-auto flex max-w-[1440px] flex-col gap-y-8 px-4 pb-16 pt-4 small:px-16">
          {fa.map((gyoker) => (
            <section
              key={gyoker.id}
              aria-labelledby={`kategoria-${gyoker.id}`}
              className="border-t border-a2-line pt-5"
              data-testid="osszes-kategoria-csoport"
            >
              <h2
                id={`kategoria-${gyoker.id}`}
                className="flex flex-wrap items-baseline gap-x-3"
              >
                <LocalizedClientLink
                  href={kategoriaUt(gyoker)}
                  className="text-[22px] font-bold leading-[30px] hover:text-a2-ocean"
                >
                  {gyoker.nev}
                </LocalizedClientLink>
                {gyoker.darab !== null ? (
                  <span className="text-[14px] font-normal text-a2-slate">
                    {t(
                      gyoker.darab === 1
                        ? "category.productCountOne"
                        : "category.productCount",
                      { count: gyoker.darab },
                    )}
                  </span>
                ) : null}
              </h2>
              {gyoker.gyerekek.length > 0 ? (
                <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-5 xsmall:grid-cols-2 small:grid-cols-4">
                  {gyoker.gyerekek.map((gyerek) => (
                    <li key={gyerek.id}>
                      <LocalizedClientLink
                        href={kategoriaUt(gyerek)}
                        className="text-[15px] font-semibold leading-[24px] hover:text-a2-ocean"
                      >
                        {gyerek.nev}
                      </LocalizedClientLink>
                      <MelyLista csomopontok={gyerek.gyerekek} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
