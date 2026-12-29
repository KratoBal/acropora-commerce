import type { HttpTypes } from "@medusajs/types"
import type { ReactNode } from "react"

import type { Translate } from "@lib/i18n/dictionary"
import { szuroLinkRel } from "@lib/seo/szuro-link"
import { LAP_MERET } from "@lib/util/lap-meret"
import type { MarkaSor } from "@lib/util/marka-szuro"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import type { SortOptions } from "@modules/store/components/refinement-list/sort-products"

import A2Kartya from "@modules/products/components/related-products/a2-kartya"
import NemregNezted from "@modules/products/components/nemreg-nezted"

import EloAllatKartya from "./elo-allat-kartya"
import KategoriaCsempek from "./kategoria-csempek"
import type { Csempe } from "./kategoria-csempek.data"
import { LINK } from "@modules/common/megjelenes"

import { JeloloNegyzet, szuroSorOsztaly } from "./jelolo-negyzet"
import MarkaLista from "./marka-lista"
import CommerceRendezes from "./rendezes"
import CommerceTermekKartya from "./termek-kartya"
import TovabbiGomb from "./tovabbi-gomb"

export { LAP_MERET }

export type ListaMorzsaElem = {
  id: string
  nev: string
  /** Missing on the last element: the page the visitor is on. */
  href?: string
}

export type ListaSavElem = {
  id: string
  nev: string
  href: string
  aktiv: boolean
}

export type ListaKategoriaSor = {
  id: string
  nev: string
  href: string
  szam: number | null
}

export type ListaLapProps = {
  t: Translate
  morzsa: ListaMorzsaElem[]
  cim: string
  leiras?: string | null
  /** Keep the line breaks of the intro text (a curated selection's own text). */
  leirasSortoressel?: boolean
  /**
   * The category manager's fields (card adf9ee85): the category's image under the intro and the text below the list (plain text, line
   * breaks kept). Missing: nothing is drawn, the page as before.
   */
  kep?: string | null
  alsoLeiras?: string | null
  /**
   * The page's world: the live-animal title face, the pickup note under the
   * intro and the two-column live-animal grid. A list that mixes both worlds
   * (all products) passes false and chooses the card per product.
   */
  eloAllat: boolean
  /**
   * THE HOME PAGE LOOK (2026-11-12, Balazs 11-10 "C mehet": the category page only): the 64 px
   * side margin of the shared header and footer on every band, and the home page serif title on
   * both branches. Default false: the store, collection, brand and selection pages keep their
   * margins (80 on the breadcrumb, 56 elsewhere) and the light title. Balazs's 10-26 word about
   * "every sub page" covered the header and the footer, not these lists (acrobot 49265).
   */
  kezdolapStilus?: boolean
  /** The quick chips; "all" first when `osszes`, the active chip filled. */
  sav: { osszes: boolean; elemek: ListaSavElem[] }
  count: number
  page: number
  /**
   * The sort the select shows; null leaves the select out (a list in a fixed
   * order, such as a curated selection, has nothing to sort).
   */
  rendezes: SortOptions | null
  /** Any filter or sort in the address: the "clear" link shows. */
  szuroAktiv: boolean
  /**
   * The filter panel renders OPEN on a phone: only what the PANEL holds (a brand, a husbandry group) counts. The sort and
   * the option filter are NOT here: the sort sits in the quick-category strip, outside the panel, and a sort-only address
   * must not push the brands and the husbandry groups above the products on a 390 px screen (barracuda on commerce #740).
   * `szuroAktiv` (any filter or sort: the clear link) stays the clear link's.
   */
  szuroNyitva: boolean
  torlesHref: string
  /** The search form's target: the shop's search page. */
  keresoAction: string
  /** The sub-category list of the filter column (hidden on a phone). */
  kategoriak: ListaKategoriaSor[]
  markaLista: MarkaSor[]
  markak: string[]
  markaLink: (id: string) => string
  /** The live-animal category's husbandry filter groups, after the brands (V2.2 S5). */
  tartasiSzakasz?: ReactNode
  /** A sentence over the grid about the filter (unchecked animals, a filter not applied). */
  szuroMegjegyzes?: ReactNode
  products: HttpTypes.StoreProduct[]
  /** The card per product: the live-animal one or the technical one. */
  eloAllatKartya: (product: HttpTypes.StoreProduct) => boolean
  uresSzoveg: string
  /**
   * The filter column (search, categories, brands). A list with nothing to
   * filter by (one brand's products) passes false: the column goes and the
   * grid takes the full width.
   */
  szuro?: boolean
  /** The address of the next page; empty when this is the last. */
  kovetkezoHref: string | null
  /**
   * The "load more" address with JS: pages 1..N+1 in one, scrolled to the first new product (`halmozott-lap.ts`). Missing: the button
   * is the plain next-page link (the lists that do not accumulate).
   */
  halmozoHref?: string | null
  /** The list holds pages 1..`page` (the accumulated list): the counter says how far it goes, from the first product. */
  halmozott?: boolean
  testId?: string
  /**
   * THE A v2 LOOK (card e9517f61, Balazs 2026-12-13 "ez a design marad ... a kategoria nezetet is ebben a designban"; mockup `irany-A/kategoria`):
   * the compact title row (title, count, sort in ONE row), the pill chips on the white page, the four-column grid of the A card (one-click
   * "Kosarba"), the "Nemreg nezted" row. `countryCode` and the vevoi translator `t` are for the A card. The live-animal card is the
   * live-animal one in both looks (the A v2 live-animal page is not designed yet). Default: no look, the page as before.
   */
  a2?: { countryCode: string; t: Translate }
  /**
   * AZ ALKATEGORIA-CSEMPEK (A v2, Balazs UNAS-mintaja): a fo- es koztes kategorian a cim alatt a csempe-racs, a gyors-kategoria sav helyett; a termeklista utana, elvalasztoval. Ures vagy hianyzo: a lap ugy
   * all, ahogy volt. Ha a kategoriának csak alkategoriai vannak (nincs sajat termeke), a lista maga elmarad.
   */
  csempek?: Csempe[]
  /**
   * BEAGYAZOTT (a markaoldal sablon "Termekek" szakasza, card 15b5ad54): nincs morzsamenu (a sablon sajatja all felette), es a cim `h2` (a sablon hero-ja az oldal `h1`-je); a rendezes, a darabszam es a racs ugyanaz.
   */
  beagyazott?: boolean
}

/**
 * THE LIST PAGE (P2, 117:30; shared since 2026-11-03).
 *
 * The category page's frame without its data: crumbs, intro, the quick chips
 * with the sort, the filter column and the result grid with the "load more"
 * link. The category page (`kategoria-lap.tsx`) and the all-products list
 * fetch their own data and hand it over; nothing here reads the shop. The
 * order and the classes are the category page's, moved without a change.
 */
export default function ListaLap({
  t,
  morzsa,
  cim,
  leiras,
  leirasSortoressel = false,
  kep = null,
  alsoLeiras = null,
  eloAllat,
  kezdolapStilus = false,
  sav,
  count,
  page,
  rendezes,
  szuroAktiv,
  szuroNyitva,
  torlesHref,
  keresoAction,
  kategoriak,
  markaLista,
  markak,
  markaLink,
  tartasiSzakasz,
  szuroMegjegyzes,
  products,
  eloAllatKartya,
  uresSzoveg,
  szuro = true,
  kovetkezoHref,
  halmozoHref = null,
  halmozott = false,
  testId = "commerce-kategoria-lap",
  a2,
  csempek = [],
  beagyazott = false,
}: ListaLapProps) {
  const markaNev = new Map(markaLista.map((sor) => [sor.id, sor.nev]))
  const eddig = Math.min(page * LAP_MERET, count)
  // the first product's place in the whole list: 1 on the accumulated list, which starts from the first
  const elso = count === 0 ? 0 : halmozott ? 1 : (page - 1) * LAP_MERET + 1
  // the side margin of the bands; the breadcrumb's old one was wider (80)
  // the A v2 look takes the home page's 64 px margin on every list page, like the category page does
  const kezdoSzel = kezdolapStilus || Boolean(a2)
  const szel = kezdoSzel ? "small:px-16" : "small:px-[56px]"
  const morzsaSzel = kezdoSzel ? "small:px-16" : "small:px-[80px]"
  // embedded (the brand page): the page around the list already holds the side margin, a second one would set the products in from the sections above
  const oldalSzel = beagyazott ? "" : `px-4 ${szel}`

  const termekszamSzoveg = t(
    count === 1 ? "category.productCountOne" : "category.productCount",
    { count },
  )
  // the chips: the sharp bars of the old look, the pills of the A v2 look
  const chipAktiv = a2
    ? "flex min-h-[var(--touch)] items-center rounded-full bg-tk-navy px-4 text-nav text-white"
    : "flex h-[42px] items-center bg-acr-navy px-6 text-[14px] font-medium text-acr-white"
  const chipLink = a2
    ? "flex min-h-[var(--touch)] items-center rounded-full border border-tk-line bg-tk-surface px-4 text-nav text-tk-ink transition-colors duration-[var(--dur-fast)] hover:border-tk-ink"
    : "flex h-[44px] items-center border border-acr-line bg-acr-white px-6 text-[14px] font-medium text-acr-ink hover:border-acr-slate"

  return (
    <div
      className={
        a2
          ? "bg-tk-bg font-text text-body text-tk-ink"
          : "bg-acr-shell font-acr-sans"
      }
      data-testid={testId}
    >
      {/* MORZSAMENU (117:42): nagybetus, 14 px, a szovegszinben. */}
      {beagyazott ? null : (
        <nav
          aria-label={t("category.breadcrumbLabel")}
          className={`mx-auto flex max-w-[1440px] items-center px-4 ${morzsaSzel} ${a2 ? "min-h-[40px]" : "min-h-[58px]"}`}
        >
          <ol
            className={
              "flex flex-wrap items-center gap-x-2 " +
              (a2
                ? "text-small text-tk-muted"
                : "text-[14px] uppercase leading-[22px] text-acr-slate")
            }
          >
            {morzsa.map((elem) =>
              elem.href ? (
                <li key={elem.id} className="flex items-center gap-2">
                  <LocalizedClientLink
                    href={elem.href}
                    className="hover:text-acr-ink"
                  >
                    {elem.nev}
                  </LocalizedClientLink>
                  <span aria-hidden="true">/</span>
                </li>
              ) : (
                <li key={elem.id} aria-current="page">
                  {elem.nev}
                </li>
              ),
            )}
          </ol>
        </nav>
      )}

      {/* BEVEZETO (117:44). A felulcim, a leiras es a "Rendszerem beállítása"
          seged adat es funkcio hijan nem jelenik meg; a leiras, ha egyszer
          lesz, igen. */}
      {a2 ? (
        /* AZ A V2 FEJ: a cim, a darabszam es a rendezes EGY sorban (mockup `irany-A/kategoria`). */
        <header
          className={`mx-auto max-w-[1440px] pb-4 pt-2 ${oldalSzel}`}
          data-testid="a2-kategoria-fej"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
              {beagyazott ? (
                <h2
                  className="text-h2 text-tk-ink"
                  data-testid="category-page-title"
                >
                  {cim}
                </h2>
              ) : (
                <h1
                  className="text-h1 text-tk-ink"
                  data-testid="category-page-title"
                >
                  {cim}
                </h1>
              )}
              <span
                className="text-small text-tk-muted"
                data-testid="kategoria-termekszam"
              >
                {termekszamSzoveg}
              </span>
            </div>
            {rendezes ? (
              <CommerceRendezes sortBy={rendezes} a2={Boolean(a2)} />
            ) : null}
          </div>
          {leiras ? (
            <p
              className={
                "mt-3 max-w-[960px] text-body text-tk-muted" +
                (leirasSortoressel ? " whitespace-pre-line" : "")
              }
            >
              {leiras}
            </p>
          ) : null}
          {
            /* above the sub-category tiles the category's own picture read as a nameless tile (test shop walk, 2026-12-24) */
            kep && !(a2 && csempek.length > 0) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={kep}
                alt=""
                className="mt-3 block h-auto max-h-[200px] w-auto max-w-full rounded-[var(--r-btn)]"
                data-testid="kategoria-kep"
              />
            ) : null
          }
          {eloAllat ? (
            <aside
              className="mt-4 max-w-[560px] rounded-[var(--r-card)] bg-tk-surface px-4 py-3 shadow-[var(--sh-1)]"
              data-testid="category-helper-livestock"
            >
              <h2 className="text-h3 text-tk-ink">
                {t("category.pickupTitle")}
              </h2>
              <p className="mt-1 text-body text-tk-muted">
                {t("category.pickupText")}
              </p>
            </aside>
          ) : null}
        </header>
      ) : (
        <header
          className={`mx-auto max-w-[1440px] px-4 pb-10 pt-8 ${szel} small:pb-[44px] small:pt-[52px]`}
        >
          <h1
            className={
              "text-[40px] leading-[44px] text-acr-ink small:text-[58px] small:leading-[62px] " +
              (eloAllat || kezdolapStilus
                ? "font-kiemelt font-normal tracking-[-0.01em]"
                : "font-light tracking-[-1px]")
            }
            data-testid="category-page-title"
          >
            {cim}
          </h1>
          {leiras ? (
            <p
              className={
                "mt-[18px] max-w-[960px] text-[18px] leading-[30px] text-acr-slate" +
                (leirasSortoressel ? " whitespace-pre-line" : "")
              }
            >
              {leiras}
            </p>
          ) : null}
          {
            /* above the sub-category tiles the category's own picture read as a nameless tile (test shop walk, 2026-12-24) */
            kep && !(a2 && csempek.length > 0) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={kep}
                alt=""
                className="mt-6 block h-auto max-h-[240px] w-auto max-w-full"
                data-testid="kategoria-kep"
              />
            ) : null
          }
          {eloAllat ? (
            /* AZ ATVETEL SOR: elo allatot csak szemelyesen adunk at. A regi
              sablon jobb oldali dobozabol lett, a bevezeto alatt all. */
            <aside
              className="mt-6 max-w-[560px] border border-acr-line bg-acr-white px-5 py-4"
              data-testid="category-helper-livestock"
            >
              <p className="text-[12px] font-medium uppercase leading-[14px] tracking-[1.8px] text-acr-slate">
                {t("category.pickupEyebrow")}
              </p>
              <h2 className="mt-2 text-[18px] font-bold leading-[22px] tracking-[-0.2px] text-acr-ink">
                {t("category.pickupTitle")}
              </h2>
              <p className="mt-1 text-[14px] leading-[22px] text-acr-slate">
                {t("category.pickupText")}
              </p>
            </aside>
          ) : null}
        </header>
      )}

      {/* AZ ALKATEGORIA-CSEMPEK (A v2): a cim alatt, a gyors-sav helyett */}
      {a2 && csempek.length > 0 ? (
        <section
          className={`mx-auto max-w-[1440px] pb-8 pt-4 ${oldalSzel}`}
          data-testid="a2-kategoria-csempek"
        >
          <KategoriaCsempek
            csempek={csempek}
            cim={t("category.subcategories")}
            sorban
          />
        </section>
      ) : null}

      {/* GYORS-KATEGORIAK ES RENDEZES (117:55), a `mist` savon. */}
      {!a2 ||
      (!(csempek.length > 0) && (sav.osszes || sav.elemek.length > 0)) ? (
        <div className={a2 ? "bg-tk-surface" : "bg-acr-mist"}>
          <div
            className={`mx-auto flex max-w-[1440px] flex-col gap-4 ${a2 ? "py-3" : "py-[18px]"} small:flex-row small:items-center small:justify-between ${oldalSzel}`}
          >
            {sav.osszes || sav.elemek.length > 0 ? (
              <ul
                className="flex min-w-0 gap-2 overflow-x-auto"
                aria-label={t("category.subcategories")}
                data-testid="gyors-kategoriak"
              >
                {sav.osszes ? (
                  <li className="shrink-0">
                    <span className={chipAktiv} aria-current="page">
                      {t("category.all")}
                    </span>
                  </li>
                ) : null}
                {sav.elemek.map((elem) => (
                  <li key={elem.id} className="shrink-0">
                    {elem.aktiv ? (
                      <span className={chipAktiv} aria-current="page">
                        {elem.nev}
                      </span>
                    ) : (
                      <LocalizedClientLink
                        href={elem.href}
                        className={chipLink}
                      >
                        {elem.nev}
                      </LocalizedClientLink>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div />
            )}
            {!a2 ? (
              <div className="flex shrink-0 items-center gap-[10px]">
                <span
                  className="text-[14px] leading-[22px] text-acr-slate"
                  data-testid="kategoria-termekszam"
                >
                  {t(
                    count === 1
                      ? "category.productCountOne"
                      : "category.productCount",
                    { count },
                  )}
                </span>
                {rendezes ? (
                  <CommerceRendezes sortBy={rendezes} a2={Boolean(a2)} />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* A csempek es a lista kozott elvalaszto (A v2); ha a kategoriának nincs sajat termeke, a lista maga elmarad */}
      {a2 && csempek.length > 0 && count > 0 ? (
        <div className={`mx-auto max-w-[1440px] ${oldalSzel}`}>
          <hr
            className="border-t border-tk-line"
            data-testid="csempek-elvalaszto"
          />
        </div>
      ) : null}
      {a2 && csempek.length > 0 && count === 0 ? null : (
        <div
          className={
            `mx-auto max-w-[1440px] pb-16 pt-8 ${oldalSzel} ` +
            (szuro ? "grid gap-7 small:grid-cols-[250px_minmax(0,1fr)]" : "")
          }
        >
          {szuro ? (
            <aside
              className="relative flex flex-col gap-[18px] self-start border border-acr-line bg-acr-white p-[18px]"
              aria-label={t("category.filter")}
              data-testid="kategoria-szurok"
            >
              {/*
              A SZURO TELEFONON OSSZECSUKHATO (V2.2 S5 melle; acrobot 46596, a mobil nezet). A `small` (1024) alatt a szuro
              doboz csak a fejlecet es a "Szurok" gombot mutatja; a tartalom (kereso, markak, tartasi csoportok) a gomb
              mogott all, kulonben a harom tartasi csoport es a markak a termekek ele tolnak egy 390 szeles kepernyon.
              JS NELKUL MUKODIK (a lap ISR): a gomb egy jelolonegyzet cimkeje, a tartalom `peer-checked`. Az `small:`-tol
              a jelolo es a gomb nem letezik, a tartalom mindig latszik, mint eddig. Ha a PANELBAN
              valasztott ertek aktiv (`szuroNyitva`: marka, tartasi csoport), a panel NYITVA rajzolodik, hogy a kivalasztott
              ertekek a betoltes utan is lathatoak legyenek (a szuro linkjei oldalt toltenek ujra). A rendezes NEM nyitja:
              az a gyors-kategoria savban all, a panelen kivul (barracuda, #740).
            */}
              <input
                id="kategoria-szurok-nyit"
                type="checkbox"
                defaultChecked={szuroNyitva}
                aria-controls="kategoria-szurok-tartalom"
                className="peer sr-only small:hidden"
                data-testid="szurok-kapcsolo"
              />
              <div className="flex items-center justify-between">
                <h2
                  className={
                    a2
                      ? "font-text text-h3 text-tk-ink"
                      : "text-[20px] leading-[34px] tracking-[-0.2px] text-acr-ink"
                  }
                >
                  {t("category.filter")}
                </h2>
                {szuroAktiv ? (
                  <LocalizedClientLink
                    href={torlesHref}
                    className={
                      a2
                        ? `${LINK} inline-flex min-h-[var(--touch)] items-center font-text text-small`
                        : "text-[14px] text-acr-ocean"
                    }
                  >
                    {t("category.clearFilter")}
                  </LocalizedClientLink>
                ) : null}
              </div>
              <label
                htmlFor="kategoria-szurok-nyit"
                className="flex h-[42px] cursor-pointer items-center justify-between border border-acr-line px-4 text-[14px] font-medium text-acr-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-acr-ocean peer-checked:[&_svg]:rotate-180 small:hidden"
                data-testid="szurok-gomb"
              >
                {t("category.filterToggle")}
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                >
                  <path d="M2 4.5 6 8.5 10 4.5" />
                </svg>
              </label>
              <div
                id="kategoria-szurok-tartalom"
                className="hidden flex-col gap-[18px] peer-checked:flex small:flex"
                data-testid="szurok-tartalom"
              >
                {/* A szuro kereso (117:79) a bolt keresojere kuld: a kategorian
              beluli kereses a kereses PR-javal jon. */}
                <form
                  action={keresoAction}
                  method="get"
                  className={
                    a2
                      ? "flex min-h-[var(--touch)] items-center rounded-[var(--r-btn)] border border-tk-field bg-tk-surface px-3 hover:border-tk-field-hover focus-within:border-tk-focus focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:[outline-color:var(--focus)]"
                      : "border border-acr-line bg-acr-mist p-3"
                  }
                >
                  <label className="sr-only" htmlFor="kategoria-kereso">
                    {t("category.searchLabel")}
                  </label>
                  <input
                    id="kategoria-kereso"
                    type="search"
                    name="q"
                    placeholder={t(
                      a2
                        ? "category.searchPlaceholderShort"
                        : "category.searchPlaceholder",
                    )}
                    className={
                      a2
                        ? "h-[var(--touch)] w-full bg-transparent font-text text-body text-tk-ink outline-none placeholder:text-tk-muted"
                        : "w-full bg-transparent text-[14px] leading-[22px] text-acr-ink outline-none placeholder:text-acr-slate"
                    }
                  />
                </form>
                {kategoriak.length > 0 ? (
                  /*
              MOBILON (a `small` alatt) A KATEGORIA SZAKASZ REJTVE: ugyanez a
              navigacio a gyors-kategoria savban vizszintesen gorgetheto, es a
              21 soros lista a termekek ele tolna (mervel 390-en). Figma mobil
              kerete ehhez a laphoz nincs; ez a mi reszponziv szabalyunk.
            */
                  <section className="hidden flex-col gap-2 border-t border-acr-line pt-[13px] small:flex">
                    <h3
                      className={
                        a2
                          ? "font-text text-h3 text-tk-ink"
                          : "text-[16px] font-medium leading-[26px] text-acr-ink"
                      }
                    >
                      {t("category.categoryHeading")}
                    </h3>
                    <ul
                      className="flex flex-col gap-2"
                      data-testid="szuro-kategoriak"
                    >
                      {kategoriak.map((sor) => (
                        <li key={sor.id}>
                          <LocalizedClientLink
                            href={sor.href}
                            className={
                              a2
                                ? szuroSorOsztaly(true, false)
                                : "flex items-center justify-between gap-2 text-[14px] leading-[22px] text-acr-slate hover:text-acr-ink"
                            }
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <JeloloNegyzet be={false} a2={Boolean(a2)} />
                              <span className="min-w-0">{sor.nev}</span>
                            </span>
                            {sor.szam !== null ? (
                              <span className="shrink-0">{sor.szam}</span>
                            ) : null}
                          </LocalizedClientLink>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {markaLista.length > 0 ? (
                  <section
                    className="flex flex-col gap-2 border-t border-acr-line pt-[13px]"
                    data-testid="szuro-markak"
                  >
                    <h3
                      className={
                        a2
                          ? "font-text text-h3 text-tk-ink"
                          : "text-[16px] font-medium leading-[26px] text-acr-ink"
                      }
                    >
                      {t("category.brandHeading")}
                    </h3>
                    <MarkaLista
                      sorok={markaLista}
                      aktiv={markak}
                      link={markaLink}
                      t={t}
                      a2={Boolean(a2)}
                    />
                  </section>
                ) : null}
                {tartasiSzakasz}
              </div>
            </aside>
          ) : null}

          <section aria-label={t("category.products")} id="category-products">
            {/* AKTIV SZUROK (117:197): a kivalasztott markak, egy-egy
              kattintassal levehetok. */}
            {markak.length > 0 ? (
              <div
                className="mb-[26px] flex flex-wrap items-center gap-2"
                data-testid="aktiv-szurok"
              >
                <span className="text-[14px] leading-[22px] text-acr-slate">
                  {t("category.activeFilters")}
                </span>
                {markak.map((id) => (
                  <a
                    key={id}
                    href={markaLink(id)}
                    rel={szuroLinkRel(markaLink(id))}
                    className="flex h-[42px] items-center bg-acr-navy px-6 text-[14px] font-medium text-acr-white"
                    aria-label={t("category.removeBrandFilter", {
                      name: markaNev.get(id) ?? t("category.brandFallback"),
                    })}
                  >
                    {markaNev.get(id) ?? t("category.unknownBrand")} ×
                  </a>
                ))}
              </div>
            ) : null}
            {szuroMegjegyzes ? (
              <p
                className="mb-[26px] text-[14px] leading-[22px] text-acr-slate"
                data-testid="szuro-megjegyzes"
              >
                {szuroMegjegyzes}
              </p>
            ) : null}
            {products.length === 0 ? (
              <p
                className="text-[14px] text-acr-slate"
                data-testid="category-products-empty"
              >
                {uresSzoveg}
              </p>
            ) : (
              <ul
                className={
                  a2
                    ? "grid grid-cols-2 gap-[var(--s-3)] small:grid-cols-3 small:gap-[var(--s-4)] large:grid-cols-4"
                    : eloAllat
                      ? "grid grid-cols-2 gap-x-3 gap-y-5 small:gap-x-5 small:gap-y-[26px] medium:grid-cols-3"
                      : "grid gap-x-5 gap-y-[26px] xsmall:grid-cols-2 medium:grid-cols-3"
                }
                data-testid="category-products-list"
              >
                {products.map((product, i) => (
                  // the anchor of the "load more" jump: the product's place in the whole list, not on this page
                  <li key={product.id} id={`kartya-${elso + i}`}>
                    {eloAllatKartya(product) ? (
                      <EloAllatKartya
                        product={product}
                        elso={i === 0}
                        t={t}
                        tomor={eloAllat}
                        gombFelirat={a2?.t("ujKezdolap.view")}
                        kerek={Boolean(a2)}
                      />
                    ) : a2 ? (
                      <A2Kartya
                        product={product}
                        countryCode={a2.countryCode}
                        t={a2.t}
                      />
                    ) : (
                      <CommerceTermekKartya
                        product={product}
                        elso={i === 0}
                        t={t}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}

            {/* TOVABBI TERMEKEK (117:359). A gomb a kovetkezo lapra visz; a
              szam azt mondja, hanyadik termekeknel tartunk, nem azt, hogy
              mind itt all. */}
            {count > 0 ? (
              <div className="mt-[26px] flex flex-col items-center gap-[10px]">
                <p
                  className="text-[14px] leading-[22px] text-acr-slate"
                  data-testid="kategoria-hol-tartunk"
                >
                  {t(
                    count === 1 ? "category.positionOne" : "category.position",
                    {
                      from:
                        page === 1 || halmozott ? eddig : `${elso}–${eddig}`,
                      count,
                    },
                  )}
                </p>
                {kovetkezoHref ? (
                  <TovabbiGomb
                    href={kovetkezoHref}
                    halmozoHref={halmozoHref}
                    rel={szuroLinkRel(kovetkezoHref)}
                    className={
                      "flex h-[54px] w-full max-w-[320px] items-center justify-center border border-acr-line bg-acr-white px-8 text-[15px] font-medium text-acr-ink" +
                      (a2 ? " rounded-[4px]" : "")
                    }
                  >
                    {t("category.loadMore")}
                  </TovabbiGomb>
                ) : null}
              </div>
            ) : null}
            {/* A LISTA ALATTI SZOVEG (card adf9ee85, `description_bottom`): sima szoveg, a sortoresekkel. */}
            {alsoLeiras ? (
              <p
                className="mt-10 max-w-[960px] whitespace-pre-line text-[15px] leading-6 text-acr-slate"
                data-testid="kategoria-also-leiras"
              >
                {alsoLeiras}
              </p>
            ) : null}
          </section>
        </div>
      )}
      {a2 ? (
        <NemregNezted countryCode={a2.countryCode} aktualisHandle="" />
      ) : null}
    </div>
  )
}
