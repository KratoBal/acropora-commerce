import { Suspense } from "react"

import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"

import { listNonEmptyRootCategories } from "@lib/data/categories"
import { getRegion } from "@lib/data/regions"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { InfoSav } from "@modules/kezdolap/fejlec/info-sav"
import { KezdolapMenu } from "@modules/kezdolap/fejlec/menu"
import { menuPontok, pontCel } from "@modules/kezdolap/fejlec/menu-adat"
import type { Szovegek } from "@modules/kezdolap/szovegek"
import CartButton from "@modules/layout/components/cart-button"
import { KosarLink } from "@modules/layout/components/cart-dropdown/kosar-link"

import { MenuPontJelzo } from "@modules/common/components/nincs-oldal/menu-jelzo"
import { TelefonMenu, type TelefonMenuPont } from "./telefon-menu"

/** Egy kategoria-sor pont: 44 px magas, mondatkezdo, a ralepett/aktualis pont alatt narancs csik csuszik be (csak transform), a fokusz befele. */
const MENUPONT =
  "relative flex min-h-[var(--touch)] shrink-0 items-center px-4 text-nav text-tk-ink after:absolute after:inset-x-4 after:bottom-1.5 after:h-0.5 after:origin-left after:scale-x-0 after:bg-tk-accent after:transition-transform after:duration-[var(--dur-base)] after:ease-[var(--ease-out)] after:content-[''] hover:after:scale-x-100 focus-visible:outline-offset-[-3px]"

/**
 * AZ A V2 NYITOOLDAL FEJLECE (card e9517f61; a mockup: `irany-A-v2`): a felso info-sav (a kezdolap sajat, szerkesztheto savja), a fo sor (logo, nagy kereso, Fiok, Kosar), alatta a
 * kek menusor. A menupontok a kezdolap menujenek adatabol jonnek (`menuPontok`: a valodi kategoriak, a szerkesztheto feliratok), tehat nincs kitalalt pont: a mockup "Ujrarendeles", "Akciok" es
 * "Segits valasztani" pontjainak ma nincs cel-oldala, ezert nem allnak ki (egy halott link rosszabb a hianyzonal). A `Termekeink` gomb a teljes katalogushoz visz.
 *
 * ASZTALIN A PONTOK LENYILNAK (Balazs, 2027-01-01, card af645b2b: "tegyetek vissza hogy lassuk"; ez felulirja a 2026-12-14-i "nem kell lenyilnia" dontest): az oktoberi terv panelje
 * (`KezdolapMenu`), a sor kulseje valtozatlan. Telefonon a sor linkjei maradnak (ott a hamburger a menu). A minta-szoveges kartya nem all ki: a vevo nem lathat "Minta adat" cimket.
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
    ? await listNonEmptyRootCategories()
    : { gyokerek: [], nevek: new Map<string, string>() }
  const pontok = menuPontok(s, menuAdat.gyokerek, menuAdat.nevek)
  const locale = localeOf(countryCode)
  const t = translator(locale)
  const kereso = s.szoveg("fejlec.kereso")
  const asztaliPontok = pontok.map((pont) =>
    pont.kartya?.minta ? { ...pont, kartya: null } : pont,
  )
  // a telefonos panel ugyanazokat a pontokat es celokat kapja, mint a kategoria-sor (sima adat a kliens-komponensnek)
  const telefonPontok: TelefonMenuPont[] = pontok.map((pont) => ({
    felirat: pont.felirat,
    href: pontCel(pont),
    oszlopok: pont.oszlopok.map((o) => ({
      cim: o.cim,
      href: o.href,
      linkek: o.linkek.map((l) => ({ nev: l.nev, href: l.href })),
    })),
    osszes: pont.osszes
      ? { nev: pont.osszes.nev, href: pont.osszes.href }
      : null,
  }))

  return (
    <div className="sticky inset-x-0 top-0 z-50" data-testid="uj-fejlec">
      {/* the 404 below offers the same categories */}
      <MenuPontJelzo
        pontok={[
          { felirat: t("ujKezdolap.allProducts"), href: "/store" },
          ...pontok.map((p) => ({ felirat: p.felirat, href: pontCel(p) })),
        ]}
      />
      <InfoSav s={s} egySor />
      <header className="bg-tk-navy font-text text-white">
        {/* TELEFONON KET SOR (Picasso 72163): elol a logo, a fiok-jel es a kosar, alatta a kereso TELJES szelessegben (46 px, a gomb mellette); a kereso a forrasban a logo utan all, a `order-last` teszi a masodik sorba. Asztalin egy sor, 72 px. */}
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2 small:h-[72px] small:flex-nowrap small:gap-x-8 small:px-16 small:py-0">
          {/* A HAMBURGER csak telefonon (a bal szelen); a kategoriak teljes kepernyos panelben (Picasso, acrobot 72200) */}
          <TelefonMenu pontok={telefonPontok} />
          <LocalizedClientLink
            href="/"
            className="mr-auto flex shrink-0 items-center small:mr-0"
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
            className="order-last flex h-[46px] w-full basis-full items-center overflow-hidden small:order-none small:h-11 small:w-auto small:min-w-0 small:flex-1 small:basis-auto rounded-[var(--r-btn)] bg-tk-surface text-body text-tk-ink"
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
              // NEM NARANCS: a narancs az oldal fo muveletet jeloli (Picasso, Balazs 08:17: Kosarba a termekoldalon, Tovabb a kosarban); a kereso gombja a fejlec masodik kekje
              className="flex h-full w-12 shrink-0 items-center justify-center bg-tk-navy-2 text-white transition-colors duration-[var(--dur-fast)] hover:bg-[#18486b]"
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
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 text-nav"
            data-testid="uj-fiok"
            aria-label={t("header.account")}
          >
            {/* telefonon csak a jel (a fiok eleres 44 px-es celpont), asztalin a jel mellett a szo */}
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="small:hidden"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
            <span aria-hidden="true" className="hidden small:inline">
              {t("header.account")}
            </span>
          </LocalizedClientLink>
          <div
            data-testid="uj-kosar"
            className="[&_[data-testid=nav-cart-link]]:flex [&_[data-testid=nav-cart-link]]:h-11 [&_[data-testid=nav-cart-link]]:min-w-11 [&_[data-testid=nav-cart-link]]:items-center [&_[data-testid=nav-cart-link]]:justify-center [&_[data-testid=nav-cart-link]]:rounded-[var(--r-btn)] [&_[data-testid=nav-cart-link]]:bg-tk-navy-2 [&_[data-testid=nav-cart-link]]:px-4 [&_[data-testid=nav-cart-link]]:text-nav [&_[data-testid=nav-cart-link]]:text-white"
          >
            <Suspense fallback={<KosarLink darab={0} locale={locale} />}>
              <CartButton osszegMutat />
            </Suspense>
          </div>
        </div>
        {/*
          A KATEGORIA-SOR VILAGOS (Picasso 2026-12-14: ketto sotet sav, a fejlec es a felso info-sav, alatta VILAGOS kategoria-sor, nem negy sotet): a sav ra jellemzo narancs "Termekeink" blokk es a kek
          menusor megszunt, az ingyenes-szallitas csik a kosarba es a termekoldalra koltozott (ott van: a kosar savja, a termeklap szallitas-blokkja). A pontok mondatkezdok (nem nagybetusek), 44 px magasak, a
          fokusz BEFELE rajzolodik (`overflow-x: auto` levagna a kulso kontúrt, barracuda 4. pont); az aktualis/ralepett pont alatt narancs csik csuszik be.
        */}
        <nav
          className="relative border-b border-tk-line bg-tk-surface text-tk-ink"
          aria-label={t("header.mainMenu")}
          data-testid="uj-menusor"
        >
          <div className="mx-auto flex w-full max-w-[1440px] items-center gap-1 overflow-x-auto px-4 small:px-16">
            <LocalizedClientLink
              href="/store"
              className={MENUPONT}
              data-testid="uj-termekeink"
            >
              {t("ujKezdolap.allProducts")}
            </LocalizedClientLink>
            {pontok.map((pont) => (
              <LocalizedClientLink
                key={pont.felirat}
                href={pontCel(pont)}
                className={`${MENUPONT} small:hidden`}
              >
                {pont.felirat}
              </LocalizedClientLink>
            ))}
            <div
              className="hidden shrink-0 self-stretch small:flex"
              data-testid="uj-lenyilo-menu"
            >
              <KezdolapMenu
                pontok={asztaliPontok}
                megjelenes={{ pont: MENUPONT, nyitott: "after:scale-x-100" }}
              />
            </div>
          </div>
        </nav>
      </header>
    </div>
  )
}
