import type { CSSProperties, ReactNode } from "react"

import type { Marka } from "@lib/data/brands"
import type { Translate } from "@lib/i18n/dictionary"
import {
  HERO_FOKUSZ_ALAP,
  heroFokuszJelzovel,
  markaHero,
  markaKepCim,
  markaLogo,
} from "@lib/util/marka-kep"
import { markaSzin } from "@lib/util/marka-szin"
import KategoriaCsempek from "@modules/categories/templates/commerce/kategoria-csempek"
import TeljesBetoltesLink from "@modules/common/components/teljes-betoltes-link"

import { eloTenyek, type MarkaCsempe } from "./tiszta"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_PRIMARY, BTN_SECONDARY, KARTYA } from "@modules/common/megjelenes"

/**
 * A MARKAOLDAL SABLON (card 15b5ad54; Picasso terve `exchange/markaoldal/MARKA-TERV.md`, a mockup `marka.html`). EGY KOZOS SZERKEZET, a markatol csak ennyi valtozik: a nagy kep, a marka szine, a szovegek, a fotok, a kategoriak.
 * MINDEN MEZO OPCIONALIS: kep nelkul egyszinu a hero (a marka szinenek sotet valtozata, szin nelkul a bolt navy-ja), tenyek nelkul nincs sav, galeria nelkul a szoveg teljes szeles, kategoria nelkul nincs csempe-szakasz.
 * A MARKA SZINE CSAK NEGY DISZITO HELYEN: a logo-chip felirata, a tenyek sav felso csikja, az aktiv szuro-chip (a termeklistaban nincs ilyen, a chip kesobbi lepes) es a "Kerdezz tolunk" sav halvany hattere (a szin 10 szazalekos valtozata).
 * A GOMB NARANCS MARAD: az oldal egyetlen fo muvelete minden oldalon (a marka-szinu gomb a vevot arra tanitana, hogy a gomb szine oldalankent mas).
 * A szin `markaSzin`-en megy at (#rrggbb, 4,5:1 fehérrel), mert stilus-attributumba kerul.
 */
export default function MarkaSablon({
  marka,
  t,
  csempek,
  termekDb = null,
  aktivKategoria = null,
  children,
}: {
  marka: Marka
  t: Translate
  csempek: MarkaCsempe[]
  /** A gyujtemeny ELO darabszama (a termeklista szama): a "<szam> termék" tenyt ez irja felul, a begepelt szam helyett. */
  termekDb?: number | null
  /** A szurt kategoria handle-je (a `?kategoria=`, csak ha a marka egyik csempeje): a chip kiemelve, a lista szurve. */
  aktivKategoria?: string | null
  /** A termeklista (a kozos lista-lap, beagyazva): a "Termékek" szakasz tartalma. */
  children: ReactNode
}) {
  const szin = markaSzin(marka.accent_color)
  const stilus = (szin ? { "--brand": szin } : {}) as CSSProperties
  const tenyek = eloTenyek(marka.facts, termekDb).slice(0, 4)
  // minden kep a bolt sajat, NORMALIZALT cime (`markaKepCim`, barracuda on #1084): ami nem az, nem rajzolodik
  const kepek = (marka.gallery ?? []).slice(0, 3).flatMap((kep) => {
    const src = markaKepCim(kep.url)
    return src ? [{ src, alt: kep.alt }] : []
  })
  // az asztali hero-kep cimenek vegen allo `#fokusz-NN` jelzo a vagas vizszintes helye (marka-kep.ts); a jelzo nelkul a cim, kozepre vagas
  const hero = markaHero(marka.hero_image_url)
  const heroKep = hero?.src ?? null
  // a telefonos kep nem kaphat jelzot (az OS elutasitja): ha mégis jelzovel erkezne, a jelzo itt is leesik, hogy se az <img src>, se a <source srcset> ne hordozza
  const heroTelefon = markaKepCim(
    typeof marka.hero_image_mobile_url === "string"
      ? heroFokuszJelzovel(marka.hero_image_mobile_url).cim
      : null,
  )
  const heroFokusz =
    hero?.fokusz != null && hero.fokusz !== HERO_FOKUSZ_ALAP
      ? hero.fokusz
      : null
  // A LOGO-CHIP CSAK A LOGO KEPE (Picasso 74205): szoveges chip a h1-gyel egyutt ketszer mondana a nevet; logo kep nelkul a chip kimarad
  const logo = markaLogo(marka.logo_url)
  const bemutato = (marka.intro ?? "")
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  const vanHeroKep = Boolean(heroKep || heroTelefon)

  return (
    <div
      className="bg-tk-bg font-text text-body text-tk-ink"
      style={stilus}
      data-testid="marka-sablon"
    >
      <div className="mx-auto max-w-[1440px] px-4 pb-16 small:px-16">
        <nav
          aria-label={t("category.breadcrumbLabel")}
          className="flex min-h-[40px] items-center text-small text-tk-muted"
        >
          <ol className="flex flex-wrap items-center gap-x-2">
            <li className="flex items-center gap-2">
              <LocalizedClientLink href="/marka" className="hover:text-tk-ink">
                {t("category.brands")}
              </LocalizedClientLink>
              <span aria-hidden="true">/</span>
            </li>
            <li aria-current="page" className="text-tk-ink">
              {marka.name}
            </li>
          </ol>
        </nav>

        {/* HERO: a kep (ha van) mogott sotet atmenet, hogy a szoveg olvashatosaga ne fuggjon a kepetol */}
        <section
          className={`relative flex items-end overflow-hidden rounded-[var(--r-card)] bg-tk-navy text-white small:min-h-[420px]${vanHeroKep ? " min-h-[460px]" : ""}`}
          style={{
            backgroundColor: szin
              ? "color-mix(in srgb, var(--brand) 55%, #061622)"
              : undefined,
          }}
          aria-labelledby="marka-cim"
          data-testid="marka-hero"
        >
          {vanHeroKep ? (
            <picture>
              {heroTelefon ? (
                <source media="(max-width: 819px)" srcSet={heroTelefon} />
              ) : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={heroKep ?? heroTelefon ?? ""}
                alt=""
                // A FOKUSZ AZ ASZTALI KEPE (barracuda, #1202): a stilus az <img>-en all, a <source> pedig 819 px alatt a TELEFONOS kepet adja, ezert a fokusz csak 820 px fole hat, ha van telefonos
                // kep (az a telefonra van vagva, es a szerkesztonek nincs ra hatasa); telefonos kep nelkul az asztali kep van a telefonon is, ott a fokusz mindket szelessegen igaz. Mindket
                // osztaly TELJES, allando szoveg (a Tailwind nem kepez osztalyt osszefuzesbol)
                className={`absolute inset-0 h-full w-full object-cover ${
                  heroFokusz !== null && heroKep
                    ? heroTelefon
                      ? "min-[820px]:[object-position:var(--hero-fokusz)]"
                      : "[object-position:var(--hero-fokusz)]"
                    : ""
                }`}
                style={
                  heroFokusz !== null && heroKep
                    ? ({
                        "--hero-fokusz": `${heroFokusz}% 50%`,
                      } as CSSProperties)
                    : undefined
                }
                data-testid="marka-hero-kep"
              />
            </picture>
          ) : null}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[linear-gradient(0deg,rgba(6,22,34,.9)_0%,rgba(6,22,34,.55)_70%,rgba(6,22,34,.2)_100%)] small:bg-[linear-gradient(90deg,rgba(6,22,34,.86)_0%,rgba(6,22,34,.5)_55%,rgba(6,22,34,.1)_100%)]"
          />
          <div className="relative grid max-w-[640px] gap-3 px-4 py-8 small:px-16 small:py-16">
            {logo ? (
              <span
                className={`inline-flex h-14 items-center justify-center justify-self-start rounded-[var(--r-btn)] px-5 ${
                  logo.vilagos
                    ? "bg-[color:var(--brand,#2d3742)] ring-1 ring-white/25"
                    : "bg-white"
                }`}
                data-testid="marka-logo"
                data-vilagos-logo={logo.vilagos ? "true" : undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={logo.src}
                  alt={marka.name}
                  className="max-h-10 w-auto"
                />
              </span>
            ) : null}
            <span className="text-label font-semibold text-[#cfe3ee]">
              {t("brandPage.eyebrow")}
            </span>
            <h1 id="marka-cim" className="text-display">
              {marka.name}
            </h1>
            {marka.tagline ? (
              <p
                className="max-w-[52ch] text-[18px] leading-[27px] text-[#dbe8f1]"
                data-testid="marka-tagline"
              >
                {marka.tagline}
              </p>
            ) : null}
            <a
              href="#termekek"
              className={`${BTN_PRIMARY} mt-2 justify-self-start`}
            >
              {t("brandPage.cta")}
            </a>
          </div>
        </section>

        {tenyek.length > 0 ? (
          <section
            aria-label={t("brandPage.factsLabel")}
            className="mt-4 grid grid-cols-1 gap-2 small:grid-cols-4 small:gap-4"
            data-testid="marka-tenyek"
          >
            {tenyek.map((teny) => (
              <div
                key={`${teny.value}-${teny.label}`}
                className={`${KARTYA} flex min-h-12 min-w-0 items-center justify-between gap-3 border-l-[3px] px-4 py-2 small:block small:border-l-0 small:border-t-[3px] small:px-5 small:py-4`}
                style={{ borderColor: szin ?? "var(--line)" }}
              >
                <b className="font-num text-[18px] font-semibold leading-[1.1] small:block small:text-[24px]">
                  {teny.value}
                </b>
                <span className="text-right text-[13px] leading-[1.3] text-tk-muted small:text-left small:text-small">
                  {teny.label}
                </span>
              </div>
            ))}
          </section>
        ) : null}

        {bemutato.length > 0 || kepek.length > 0 ? (
          <section
            className={
              "mt-12 grid items-center gap-8 small:mt-16 " +
              (kepek.length > 0
                ? "small:grid-cols-[1.1fr_1fr] small:gap-14"
                : "")
            }
            data-testid="marka-bemutato"
          >
            <div>
              <h2 className="mb-3 text-h2">{t("brandPage.aboutTitle")}</h2>
              {bemutato.map((bekezdes) => (
                <p key={bekezdes} className="mt-3 first:mt-0">
                  {bekezdes}
                </p>
              ))}
            </div>
            {kepek.length > 0 ? (
              <div
                className="grid grid-cols-2 gap-3"
                data-testid="marka-galeria"
              >
                {kepek.map((kep, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={kep.src}
                    src={kep.src}
                    alt={kep.alt}
                    loading="lazy"
                    className={
                      "w-full rounded-[var(--r-card)] object-cover " +
                      (i === 0 && kepek.length > 1
                        ? "col-span-2 aspect-[16/8]"
                        : "aspect-[4/3]")
                    }
                  />
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {csempek.length > 0 ? (
          <section className="mt-12 small:mt-16" data-testid="marka-csempek">
            <h2 className="mb-3 text-h2">{t("brandPage.tilesTitle")}</h2>
            <KategoriaCsempek
              csempek={csempek}
              cim={t("brandPage.tilesTitle")}
            />
          </section>
        ) : null}

        <section
          id="termekek"
          className="mt-12 scroll-mt-24 small:mt-16"
          data-testid="marka-termekek"
        >
          {csempek.length > 0 ? (
            <nav aria-label={t("brandPage.tilesTitle")} className="mb-4">
              {/* telefonon vizszintesen gorgetheto, ugyanaz, mint a kategoriaoldal gyors-savja (Picasso 74354): nincs tordeles, a lista eleje nem tolodik le */}
              <ul
                className="flex min-w-0 gap-2 overflow-x-auto"
                data-testid="marka-chipek"
              >
                {[
                  {
                    kulcs: "mind",
                    nev: t("category.all"),
                    href: `/marka/${encodeURIComponent(marka.handle)}#termekek`,
                    aktiv: !aktivKategoria,
                  },
                  ...csempek.map((csempe) => ({
                    kulcs: csempe.id,
                    nev: csempe.nev,
                    href: csempe.href,
                    aktiv: aktivKategoria === csempe.handle,
                  })),
                ].map((chip) => (
                  <li key={chip.kulcs} className="shrink-0">
                    <TeljesBetoltesLink
                      href={chip.href}
                      aria-current={chip.aktiv ? "true" : undefined}
                      className={
                        chip.aktiv
                          ? "flex min-h-[var(--touch)] items-center rounded-full bg-tk-navy px-4 text-nav text-white"
                          : "flex min-h-[var(--touch)] items-center rounded-full border border-tk-line bg-tk-surface px-4 text-nav text-tk-ink transition-colors duration-[var(--dur-fast)] hover:border-tk-ink"
                      }
                      style={
                        chip.aktiv && szin
                          ? { backgroundColor: "var(--brand)" }
                          : undefined
                      }
                    >
                      {chip.nev}
                    </TeljesBetoltesLink>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          {children}
        </section>

        <section
          className="mt-12 flex flex-col gap-4 rounded-[var(--r-card)] px-4 py-5 small:mt-16 small:flex-row small:items-center small:justify-between small:px-14 small:py-6"
          style={{
            background: `color-mix(in srgb, ${szin ? "var(--brand)" : "var(--navy)"} 10%, #f1f4f7)`,
          }}
          data-testid="marka-kerdezz"
        >
          <div>
            <h2 className="text-h2">{t("brandPage.askTitle")}</h2>
            <p className="text-tk-ink">{t("brandPage.askText")}</p>
          </div>
          <LocalizedClientLink
            href="/elerhetosegek"
            className={`${BTN_SECONDARY} w-full small:w-auto`}
          >
            {t("brandPage.askButton")}
          </LocalizedClientLink>
        </section>
      </div>
    </div>
  )
}
