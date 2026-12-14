import { Suspense } from "react"

import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"

import { listNonEmptyRootCategories } from "@lib/data/categories"
import { getRegion } from "@lib/data/regions"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { InfoSav } from "@modules/kezdolap/fejlec/info-sav"
import { menuPontok } from "@modules/kezdolap/fejlec/menu-adat"
import type { Szovegek } from "@modules/kezdolap/szovegek"
import CartButton from "@modules/layout/components/cart-button"
import { KosarLink } from "@modules/layout/components/cart-dropdown/kosar-link"

import SzallitasiCsik from "./szallitasi-csik"

/**
 * AZ A V2 NYITOOLDAL FEJLECE (card e9517f61; a mockup: `irany-A-v2`): a felso info-sav (a kezdolap sajat, szerkesztheto savja), a fo sor (logo, nagy kereso, Fiok, Kosar), alatta a
 * kek menusor. A menupontok a kezdolap menujenek adatabol jonnek (`menuPontok`: a valodi kategoriak, a szerkesztheto feliratok), tehat nincs kitalalt pont: a mockup "Ujrarendeles", "Akciok" es
 * "Segits valasztani" pontjainak ma nincs cel-oldala, ezert nem allnak ki (egy halott link rosszabb a hianyzonal). A `Termekeink` gomb a teljes katalogushoz visz; a lenyilo panel ebben a
 * korben nincs, a pontok a kategoria-lapokra mutatnak.
 *
 * Csak az uj, nem indexelt nyitooldalon all (`(uj-kezdolap)`), amig Balazs vagy Luca szava a `/`-t at nem kapcsolja.
 */
export default async function UjFejlec({
  s,
  countryCode,
}: {
  s: Szovegek
  countryCode: string
}) {
  const region = await getRegion(countryCode)
  const menuAdat = region
    ? await listNonEmptyRootCategories(region.id)
    : { gyokerek: [], nevek: new Map<string, string>() }
  const pontok = menuPontok(s, menuAdat.gyokerek, menuAdat.nevek)
  const locale = localeOf(countryCode)
  const t = translator(locale)
  const kereso = s.szoveg("fejlec.kereso")

  return (
    <div className="sticky inset-x-0 top-0 z-50" data-testid="uj-fejlec">
      <InfoSav s={s} />
      <header className="bg-a2-navy font-acr-sans text-white">
        <div className="mx-auto flex h-[72px] w-full max-w-[1440px] items-center gap-4 px-4 small:gap-8 small:px-16">
          <LocalizedClientLink
            href="/"
            className="flex shrink-0 items-center"
            data-testid="uj-logo"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/acropora-logo.svg"
              alt="Acropora"
              className="block h-[44px] w-auto brightness-0 invert"
            />
          </LocalizedClientLink>
          <form
            action={`/${countryCode}/store`}
            method="get"
            role="search"
            className="flex h-11 min-w-0 flex-1 items-center overflow-hidden rounded-[4px] bg-white text-[14px] text-a2-ink"
            data-testid="uj-kereso"
          >
            <label className="sr-only" htmlFor="uj-kereso-mezo">
              {kereso}
            </label>
            <input
              id="uj-kereso-mezo"
              type="search"
              name="q"
              placeholder={kereso}
              className="h-full w-full bg-transparent px-4 outline-none"
            />
            <button
              type="submit"
              className="flex h-full w-12 shrink-0 items-center justify-center bg-a2-orange text-white"
              aria-label={kereso}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <circle cx="7" cy="7" r="5.2" />
                <path d="M11 11l3.5 3.5" />
              </svg>
            </button>
          </form>
          <LocalizedClientLink
            href="/account"
            className="hidden min-h-11 items-center gap-2 text-[14px] font-medium small:flex"
            data-testid="uj-fiok"
          >
            {t("header.account")}
          </LocalizedClientLink>
          <div
            data-testid="uj-kosar"
            className="[&_[data-testid=nav-cart-link]]:flex [&_[data-testid=nav-cart-link]]:h-11 [&_[data-testid=nav-cart-link]]:min-w-11 [&_[data-testid=nav-cart-link]]:items-center [&_[data-testid=nav-cart-link]]:justify-center [&_[data-testid=nav-cart-link]]:rounded-[4px] [&_[data-testid=nav-cart-link]]:bg-a2-ocean [&_[data-testid=nav-cart-link]]:px-4 [&_[data-testid=nav-cart-link]]:text-white"
          >
            <Suspense fallback={<KosarLink darab={0} locale={locale} />}>
              <CartButton osszegMutat />
            </Suspense>
          </div>
        </div>
        <Suspense fallback={null}>
          <SzallitasiCsik t={t} />
        </Suspense>
        <nav
          className="bg-a2-ocean"
          aria-label={t("header.mainMenu")}
          data-testid="uj-menusor"
        >
          <div className="mx-auto flex h-11 w-full max-w-[1440px] items-stretch gap-1 overflow-x-auto px-4 small:px-16">
            <LocalizedClientLink
              href="/store"
              className="flex shrink-0 items-center bg-a2-orange px-5 text-[13px] font-semibold uppercase tracking-[0.04em] text-white"
              data-testid="uj-termekeink"
            >
              {t("ujKezdolap.allProducts")}
            </LocalizedClientLink>
            {pontok.map((pont) => (
              <LocalizedClientLink
                key={pont.felirat}
                href={
                  pont.href ??
                  pont.oszlopok[0]?.href ??
                  pont.osszes?.href ??
                  "/store"
                }
                className="flex shrink-0 items-center px-4 text-[13px] font-medium uppercase tracking-[0.04em] text-white/90 hover:text-white"
              >
                {pont.felirat}
              </LocalizedClientLink>
            ))}
          </div>
        </nav>
      </header>
    </div>
  )
}
