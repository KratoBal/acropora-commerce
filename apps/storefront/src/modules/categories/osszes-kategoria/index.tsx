import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import KategoriaCsempek from "../templates/commerce/kategoria-csempek"

import type { FaCsomopont } from "./fa"
import type { KategoriaCsoport } from "./csoportok"

const kategoriaUt = (c: FaCsomopont) =>
  `/categories/${encodeURIComponent(c.handle)}`

/**
 * AZ "OSSZES KATEGORIA" OLDAL (card adf9ee85; a nyitolap bal oszlopanak also sora ide visz). A nem ures gyokerek szerint csoportositva: a gyoker a szakasz cime (a termekszamaval), alatta a gyerekei CSEMPEKENT (Balazs 2026-12-15:
 * "nekem igy jon be"): ugyanaz a csempe-racs, mint a kategoria-lapon (nagy kep, nev, 4 oszlop asztalon, rahuzasra lenyilo alkategoria-lista). A melyebb szintek a csempe listajaban vannak (egy szint, legfeljebb 8), a tobbi a cel-lapon.
 * Az A v2 szinei, mint a fejlec es a nyitolap; amig nincs kategoria, egy mondat mondja meg, nem egy ures racs.
 */
export function OsszesKategoriaLap({
  csoportok,
  countryCode = "hu",
}: {
  csoportok: readonly KategoriaCsoport[]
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
      {csoportok.length === 0 ? (
        <div className="mx-auto max-w-[1440px] px-4 pb-16 pt-4 small:px-16">
          <p
            className="text-[14px] text-a2-slate"
            data-testid="osszes-kategoria-ures"
          >
            {t("categoryIndex.empty")}
          </p>
        </div>
      ) : (
        <div className="mx-auto flex max-w-[1440px] flex-col gap-y-10 px-4 pb-16 pt-4 small:gap-y-14 small:px-16">
          {csoportok.map(({ gyoker, csempek }) => (
            <section
              key={gyoker.id}
              aria-labelledby={`kategoria-${gyoker.id}`}
              className="border-t border-a2-line pt-4 small:pt-5"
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
              {csempek.length > 0 ? (
                <div className="mt-3 small:mt-4">
                  <KategoriaCsempek
                    csempek={csempek}
                    cim={`${t("category.subcategories")}: ${gyoker.nev}`}
                  />
                </div>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
