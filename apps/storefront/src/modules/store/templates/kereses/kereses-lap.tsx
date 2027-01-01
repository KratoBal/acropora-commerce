import { listCategories } from "@lib/data/categories"
import { listProducts, listProductsWithSort } from "@lib/data/products"
import { keresesTalalatok } from "@lib/data/termek-kereses"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { katalogusSzerkezet } from "@lib/szerver/katalogus-szerkezet"
import {
  gyokerSorok,
  keresesCim,
  szurtAzonositok,
  talalatMarkai,
  type TalalatTermek,
} from "@lib/util/kereses-talalatok"
import { szuroLinkRel } from "@lib/seo/szuro-link"
import { keresesSzuro } from "@lib/util/kereses-szuro"
import { markaValtas } from "@lib/util/marka-szuro"
import { TERMEKLISTA_MEZOK } from "@lib/util/termeklista-mezok"
import MarkaLista from "@modules/categories/templates/commerce/marka-lista"
import CommerceRendezes from "@modules/categories/templates/commerce/rendezes"
import { a2Lista } from "@modules/categories/templates/commerce/a2-lista"
import ListaKartya, {
  A2_RACS,
} from "@modules/categories/templates/commerce/lista-kartya"
import { BTN_SECONDARY, KARTYA, LINK } from "@modules/common/megjelenes"
import { vilagaTermeknek } from "@modules/products/components/lap-vaz/vilag-valto"

import {
  A2_BEMENET,
  A2_CHIP,
  A2_CHIP_AKTIV,
  A2_CIM,
  A2_LAP,
  A2_MEZO,
} from "./a2-osztalyok"
import NincsTalalatLap from "./nincs-talalat-lap"

/** A gyoker-ful alakja: mobilon 28 magas, 500/10.5 (254:64); asztalon 40, 14 px (152:119). */
const FUL =
  "flex h-[28px] items-center border px-[9px] text-[10.5px] font-medium leading-[14px] small:h-[40px] small:px-3 small:text-[14px] small:leading-[22px] "
import type { SortOptions } from "@modules/store/components/refinement-list/sort-products"

/**
 * A KERESESI TALALATOK LAPJA (P2, 4a), a handoff CANONICAL "Search /
 * Results / Desktop" kerete szerint: 152:88.
 *
 * Csak akkor all, ha van keresoszo; kereses nelkul a "Minden termék" lap
 * valtozatlan. Ami a keretbol adat vagy funkcio hijan kimaradt (helyesiras-
 * javaslat, "Legjobb találat", Típus-, Készlet- es Ár-szuro), a
 * `docs/P2-SEARCH.md` sorolja fel.
 */
export const TALALAT_LAP = 18
const META_LAP = 100

/**
 * The results' roots and brands. They come from the structure in memory: a search is never cached, and asking the shop for them, a hundred
 * products at a time, was most of the page's work (measured 2026-12-23: six of eight requests for "hal"). Only what the structure does not
 * know yet, a product published in the last minutes, is asked for.
 */
async function talalatAdatok(
  ids: string[],
  countryCode: string,
): Promise<TalalatTermek[]> {
  const ismert =
    (await katalogusSzerkezet().catch(() => null))?.besorolas(ids) ?? []
  const ismertIdk = new Set(ismert.map(({ id }) => id))
  const ujak = ids.filter((id) => !ismertIdk.has(id))
  const lapok = Math.ceil(ujak.length / META_LAP)
  const valaszok = await Promise.all(
    Array.from({ length: lapok }, (_, i) =>
      listProducts({
        pageParam: 1,
        queryParams: {
          id: ujak.slice(i * META_LAP, (i + 1) * META_LAP),
          limit: META_LAP,
          fields: "id,collection.id,collection.title,*categories",
        },
        countryCode,
      }).catch(() => null),
    ),
  )
  return [
    ...ismert,
    ...valaszok.flatMap(
      (v) => (v?.response.products ?? []) as unknown as TalalatTermek[],
    ),
  ]
}

export default async function KeresesLap({
  kereses,
  countryCode,
  sortBy,
  page,
  gyoker,
  markak = [],
}: {
  kereses: string
  countryCode: string
  sortBy?: SortOptions
  page: number
  gyoker?: string
  markak?: string[]
}) {
  // the page's language is its path segment's (`hu`, `en-hu`)
  const t = translator(localeOf(countryCode))
  // the A v2 look of the category page, behind the same switch
  const a2 = await a2Lista(countryCode)
  const szel = a2 ? "small:px-16" : "small:px-[56px]"
  // rendezes nelkul a talalati sorrend a rangsor (relevancia); a vevo valasztotta rendezes a mai: legujabb vagy ar
  const talalat = await keresesTalalatok(kereses, { relevancia: !sortBy })
  // the products meeting only some of the words, after the full matches (d1170ac0)
  const reszleges = talalat.reszleges ?? []
  // NULLA TALALAT: sajat lap (253:57), tippekkel es kategoriakkal (P2, 4b).
  if (talalat.count === 0 && reszleges.length === 0)
    return NincsTalalatLap({
      kereses,
      countryCode,
      elerhetetlen: talalat.elerhetetlen === true,
    })
  const adatok = await talalatAdatok(
    [...talalat.ids, ...reszleges],
    countryCode,
  )
  const gyokerek = gyokerSorok(adatok)
  // A Márka lista a kivalasztott gyoker talalataibol szamol, a markatol fuggetlenul.
  const markaLista = talalatMarkai(
    gyoker
      ? adatok.filter((a) => (a.categories ?? []).some((k) => k.id === gyoker))
      : adatok,
  )
  /*
    A NULLA TALALAT KULON AG, a merett `keresesSzuro` dont: egy URES `id`
    halmazzal a lekerdezes a TELJES katalogust adhatna vissza. Ilyenkor el sem
    inditjuk. A szurt nezet ugyanigy: a szurokkel egyutt ures lista nem mehet ki.
  */
  const teljesSzurt = szurtAzonositok(talalat.ids, adatok, { gyoker, markak })
  const reszSzurt = szurtAzonositok(reszleges, adatok, { gyoker, markak })
  // a price order would mix the two: it shows the full matches, and the partial ones only when there is no full one
  const arSzerint = sortBy === "price_asc" || sortBy === "price_desc"
  const arMiattKimaradt =
    arSzerint && teljesSzurt.length > 0 && reszSzurt.length > 0
  const szuro = keresesSzuro(
    arMiattKimaradt ? teljesSzurt : [...teljesSzurt, ...reszSzurt],
  )

  const lista = !szuro.nullaTalalat
    ? await listProductsWithSort({
        page,
        queryParams: {
          id: szuro.ids,
          limit: TALALAT_LAP,
          // the categories too: the card choice (live animal or technical) reads them
          fields: `${TERMEKLISTA_MEZOK}*collection,*categories`,
        },
        sortBy,
        countryCode,
        // a vegpont `created_at DESC` sorrendben adja az azonositokat: a lap csak a sajatjait kerdezi le
        azonositokIdorendben: true,
      })
    : null
  // the catalogue resolves a leaf's root (as on the product page); a failure
  // leaves the technical card, it does not break the search
  const katalogus = lista
    ? await listCategories({
        fields: "id,name,handle,parent_category_id",
      }).catch(() => [])
    : []
  const products = lista?.response.products ?? []
  const reszlegesIdk = new Set(reszleges)
  const teljesLapon = products.filter((p) => !reszlegesIdk.has(p.id))
  const reszLapon = products.filter((p) => reszlegesIdk.has(p.id))
  const count = lista?.response.count ?? 0
  // the sorter stays when the price order left the partial ones out, or there is no way back
  const rendezheto = count > 1 || arMiattKimaradt
  const eddig = Math.min(page * TALALAT_LAP, count)
  const elso = count === 0 ? 0 : (page - 1) * TALALAT_LAP + 1
  const cim = (valtozas: {
    gyoker?: string | null
    markak?: string[]
    page?: number
  }) =>
    keresesCim({
      q: kereses,
      gyoker:
        valtozas.gyoker === null ? undefined : (valtozas.gyoker ?? gyoker),
      markak: valtozas.markak ?? markak,
      sortBy,
      page: valtozas.page,
    })

  /** The product grid; the very first card of the page is loaded eagerly. */
  const racs = (termekek: typeof products, testid: string) => (
    <ul
      className={
        a2
          ? A2_RACS
          : "grid grid-cols-2 gap-[14px] small:gap-x-5 small:gap-y-[26px] medium:grid-cols-3"
      }
      data-testid={testid}
    >
      {termekek.map((product) => (
        <li key={product.id}>
          {/* the category page's own card: a live animal gets the live-animal card (no quick add to cart); both compact, two columns */}
          <ListaKartya
            product={product}
            eloAllat={vilagaTermeknek(product, katalogus) === "sotet"}
            elso={product === products[0]}
            t={t}
            a2={a2}
            tomorMuszaki
          />
        </li>
      ))}
    </ul>
  )

  const aktivSzurok = (gyoker ? 1 : 0) + markak.length
  /** A szuro tartalma: asztalon az oszlopban, mobilon a "Szűrők" panelben. */
  const szuroTorzs = (asztali: boolean) => (
    <>
      <div className="flex items-center justify-between">
        <h2
          className={
            a2
              ? "text-h3 text-tk-ink"
              : "text-[20px] leading-[34px] tracking-[-0.2px] text-acr-ink"
          }
        >
          {t("search.filters")}
        </h2>
        {gyoker || markak.length > 0 ? (
          <a
            href={cim({ gyoker: null, markak: [] })}
            rel={szuroLinkRel(cim({ gyoker: null, markak: [] }))}
            className={
              a2
                ? `${LINK} inline-flex min-h-[var(--touch)] items-center text-small`
                : "text-[14px] text-acr-ocean"
            }
          >
            {t("search.clear")}
          </a>
        ) : null}
      </div>
      {markaLista.length > 0 ? (
        <section
          className="flex flex-col gap-2 border-t border-acr-line pt-[13px]"
          data-testid={asztali ? "kereses-markak" : undefined}
        >
          <h3
            className={
              a2
                ? "text-h3 text-tk-ink"
                : "text-[16px] font-medium leading-[26px] text-acr-ink"
            }
          >
            {t("search.brand")}
          </h3>
          <MarkaLista
            sorok={markaLista}
            aktiv={markak}
            link={(id) => cim({ markak: markaValtas(markak, id) })}
            t={t}
            a2={Boolean(a2)}
          />
        </section>
      ) : (
        <p className="text-[14px] leading-[22px] text-acr-slate">
          {t("search.noBrandData")}
        </p>
      )}
    </>
  )

  return (
    <div
      className={a2 ? A2_LAP : "bg-acr-shell font-acr-sans"}
      data-testid="kereses-lap"
    >
      {/*
        FEJ (152:108; mobilon 254:58): felulcim, cim, a nagy kereso mezo a
        kerdessel. Mobilon nincs felulcim, a cim 600/26, a mezo 48 magas.
      */}
      <header
        className={`mx-auto flex max-w-[1440px] flex-col gap-3 px-4 ${a2 ? "pb-4 pt-6" : "pb-6 pt-[18px] small:pt-[42px]"} ${szel}`}
      >
        {a2 ? null : (
          <p className="hidden text-[12px] font-medium uppercase leading-[16px] tracking-[1.8px] text-acr-heritage small:block">
            {t("search.eyebrow")}
          </p>
        )}
        <h1
          className={
            a2
              ? A2_CIM
              : "text-[26px] font-semibold leading-[34px] text-acr-ink small:text-[46px] small:font-light small:leading-[62px] small:tracking-[-1px]"
          }
          data-testid="store-page-title"
        >
          {t("search.resultsTitle")}
        </h1>
        <form
          action={`/${countryCode}/store`}
          method="get"
          className={
            a2
              ? A2_MEZO
              : "flex h-[48px] items-center gap-[10px] border border-acr-line bg-acr-white px-3 small:h-[64px] small:gap-3 small:border-acr-slate small:bg-acr-shell small:px-4 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:[outline-color:var(--acr-color-heritage)]"
          }
        >
          <span
            className={
              a2
                ? "text-[17px] leading-[22px] text-tk-muted"
                : "text-[17px] leading-[22px] text-acr-heritage small:text-[28px] small:leading-[34px]"
            }
            aria-hidden="true"
          >
            ⌕
          </span>
          <label className="sr-only" htmlFor="kereses-lap-mezo">
            {t("search.searchLabel")}
          </label>
          <input
            id="kereses-lap-mezo"
            type="search"
            name="q"
            defaultValue={kereses}
            className={
              a2
                ? A2_BEMENET
                : "h-full min-w-0 flex-1 bg-transparent text-[14px] leading-[18px] text-acr-ink outline-none small:text-[18px] small:leading-[30px]"
            }
          />
        </form>
        <p
          className={
            a2
              ? "text-small text-tk-muted"
              : "text-[12.5px] leading-[16px] text-acr-slate small:text-[14px] small:leading-[22px]"
          }
          data-testid="kereses-talalatszam"
        >
          {talalat.count === 0
            ? t(
                reszleges.length === 1
                  ? "search.onlyPartialOne"
                  : "search.onlyPartial",
                { count: reszleges.length, query: kereses },
              )
            : t(
                talalat.count === 1 ? "search.countForOne" : "search.countFor",
                { count: talalat.count, query: kereses },
              )}
          {talalat.count > 0 && reszleges.length > 0
            ? t(
                reszleges.length === 1
                  ? "search.alsoPartialOne"
                  : "search.alsoPartial",
                { count: reszleges.length },
              )
            : null}
        </p>
        {/*
          A CSONKOLAS KIMONDVA (a #379 atvetele): a vegpont legfeljebb 3000
          azonositot ad (a kartya 30b376de elott 200-at), `created_at` szerint csokkenoen, es a valaszban
          jelzi, ha levagott. A szam a valaszbol jon, nem egy beirt hatarbol.
        */}
        {talalat.csonkolt ? (
          <p
            className={
              a2
                ? "text-small text-tk-muted"
                : "text-[12.5px] leading-[16px] text-acr-slate small:text-[14px] small:leading-[22px]"
            }
            data-testid="kereses-csonkolt"
          >
            {t("search.truncated", { count: talalat.count })}
            {/*
              AZ AR SZERINTI SORREND A LEVAGOTT LISTAN BELUL ERVENYES (kartya 30b376de): a bolt a levagas elott nem tud
              ar szerint rendezni (a kirakat a regio es az arlistak szerint szamolt arral rendez, azt a keresesi SQL nem
              latja), tehat a lap mondja ki.
            */}
            {sortBy === "price_asc" || sortBy === "price_desc" ? (
              <span className="block" data-testid="kereses-csonkolt-ar">
                {t("search.truncatedPriceSort", { count: talalat.count })}
              </span>
            ) : null}
          </p>
        ) : null}
        {/* GYOKER-FULEK (152:119): "Összes" es a talalatok gyokerei. */}
        {gyokerek.length > 1 ? (
          <ul
            className="flex gap-[6px] overflow-x-auto pt-1 small:gap-2"
            aria-label={t("search.rootsLabel")}
            data-testid="kereses-gyokerek"
          >
            <li className="shrink-0">
              <a
                href={cim({ gyoker: null, markak: [] })}
                rel={szuroLinkRel(cim({ gyoker: null, markak: [] }))}
                aria-current={gyoker ? undefined : "page"}
                className={
                  a2
                    ? gyoker
                      ? `${A2_CHIP} gap-1`
                      : `${A2_CHIP_AKTIV} gap-1`
                    : FUL +
                      (gyoker
                        ? "border-acr-line bg-acr-white text-acr-ink small:font-normal"
                        : "border-acr-heritage bg-acr-heritage font-medium text-acr-white")
                }
              >
                {t("search.all")}
              </a>
            </li>
            {gyokerek.map((sor) => (
              <li key={sor.id} className="shrink-0">
                <a
                  href={cim({ gyoker: sor.id, markak: [] })}
                  rel={szuroLinkRel(cim({ gyoker: sor.id, markak: [] }))}
                  aria-current={gyoker === sor.id ? "page" : undefined}
                  className={
                    a2
                      ? gyoker === sor.id
                        ? `${A2_CHIP_AKTIV} gap-1`
                        : `${A2_CHIP} gap-1`
                      : FUL +
                        (gyoker === sor.id
                          ? "border-acr-heritage bg-acr-heritage font-medium text-acr-white"
                          : "border-acr-line bg-acr-white text-acr-ink small:font-normal")
                  }
                >
                  {sor.nev}
                  <span className="hidden small:inline">{" ·"}</span> {sor.szam}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </header>

      <div
        className={`mx-auto grid max-w-[1440px] gap-3 px-4 pb-16 small:grid-cols-[240px_minmax(0,1fr)] small:gap-7 ${szel}`}
      >
        {/*
          MOBILON (254:73) a szuro egy "Szűrők" gomb mogott all, mellette a
          rendezes; a panel a racs fole nyilik. Natív <details>, JS nelkul. Az
          asztali oszlop ugyanazt a tartalmat rajzolja; a ket peldany a
          lathatosagban kulonbozik, nem a tartalomban.
          A gomb rovid, a rendezo kapja a maradekot: felszeles dobozban a
          sorrendek felirata 16 kepponton levagodott (360-on 142 kellett, 104 volt).
        */}
        <div className="relative flex gap-2 small:hidden">
          <details
            className="group w-[104px] shrink-0"
            data-testid="kereses-szurok-mobil"
          >
            <summary
              className={`flex cursor-pointer list-none items-center justify-center [&::-webkit-details-marker]:hidden ${a2 ? "h-[var(--touch)] rounded-[var(--r-btn)] border border-tk-field bg-tk-surface text-body text-tk-ink" : "h-[42px] border border-acr-line bg-acr-white text-[12.5px] font-medium leading-[16px] text-acr-ink"}`}
            >
              {t("search.filtersButton")}
              {aktivSzurok > 0 ? ` ${aktivSzurok}` : ""}
            </summary>
            <div
              className={`absolute inset-x-0 top-full z-10 mt-2 flex flex-col gap-4 p-4 ${a2 ? KARTYA : "border border-acr-line bg-acr-white"}`}
            >
              {szuroTorzs(false)}
            </div>
          </details>
          {rendezheto ? (
            <div
              // the old look shrinks the sorter to its bar; the A v2 sorter keeps its own height, border and type
              className={`min-w-0 flex-1 [&_select]:w-full ${a2 ? "" : "[&_label]:h-[42px] [&_label]:border-acr-line [&_select]:text-[12.5px]"}`}
            >
              <CommerceRendezes
                sortBy={sortBy ?? "relevance"}
                relevancia
                a2={Boolean(a2)}
              />
            </div>
          ) : null}
        </div>
        <aside
          className={`hidden flex-col gap-4 self-start p-4 small:flex ${a2 ? KARTYA : "border border-acr-line bg-acr-white"}`}
          aria-label={t("search.filters")}
          data-testid="kereses-szurok"
        >
          {szuroTorzs(true)}
        </aside>

        <section aria-label={t("search.resultsLabel")} id="kereses-talalatok">
          {/*
            A CSOPORT FEJE (152:189): a kivalasztott gyoker neve 300/28, jobbra
            a szam. A rendezes a keretben nincs, a bolt meglevo funkcioja: marad.
          */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 small:mb-[18px]">
            <h2
              className={
                a2
                  ? "text-h2 text-tk-ink"
                  : "text-[18px] font-semibold leading-[23px] text-acr-ink small:text-[28px] small:font-light small:leading-[50px] small:tracking-[-0.6px]"
              }
              data-testid="kereses-csoport-cim"
            >
              {gyokerek.find((sor) => sor.id === gyoker)?.nev ??
                t("search.groupAll")}
            </h2>
            <div className="flex items-center gap-4">
              <span className="text-[14px] leading-[22px] text-acr-slate">
                {t(
                  count === 1 ? "search.resultCountOne" : "search.resultCount",
                  { count },
                )}
              </span>
              {rendezheto ? (
                <div className="hidden small:block">
                  <CommerceRendezes
                    sortBy={sortBy ?? "relevance"}
                    relevancia
                    a2={Boolean(a2)}
                  />
                </div>
              ) : null}
            </div>
          </div>
          {arMiattKimaradt ? (
            <p
              className="mb-3 text-[14px] leading-[22px] text-acr-slate"
              data-testid="kereses-reszleges-ar"
            >
              {t("search.partialPriceSort", { count: reszSzurt.length })}
            </p>
          ) : null}
          {products.length === 0 ? (
            <p
              className="text-[14px] text-acr-slate"
              data-testid="kereses-szurt-ures"
            >
              {t("search.filteredEmpty")}
            </p>
          ) : null}
          {teljesLapon.length > 0 ? racs(teljesLapon, "products-list") : null}
          {reszLapon.length > 0 ? (
            <div
              className={teljesLapon.length > 0 ? "mt-[26px]" : undefined}
              data-testid="kereses-reszleges-blokk"
            >
              <h3
                className={
                  a2
                    ? "text-h3 text-tk-ink"
                    : "text-[18px] font-semibold leading-[23px] text-acr-ink"
                }
              >
                {t("search.partialTitle")}
              </h3>
              <p className="mb-3 mt-1 text-[14px] leading-[22px] text-acr-slate">
                {t("search.partialNote")}
              </p>
              {racs(reszLapon, "kereses-reszleges")}
            </div>
          ) : null}
          {count > 0 ? (
            <div className="mt-[26px] flex flex-col items-center gap-[10px]">
              <p
                className="text-[14px] leading-[22px] text-acr-slate"
                data-testid="kereses-hol-tartunk"
              >
                {t(count === 1 ? "search.positionOne" : "search.position", {
                  from: page === 1 ? eddig : `${elso}–${eddig}`,
                  count,
                })}
              </p>
              {count > page * TALALAT_LAP ? (
                <a
                  href={cim({ page: page + 1 })}
                  rel={szuroLinkRel(cim({ page: page + 1 }))}
                  className={
                    a2
                      ? `${BTN_SECONDARY} w-full max-w-[320px]`
                      : "flex h-[54px] w-full max-w-[320px] items-center justify-center border border-acr-line bg-acr-white px-8 text-[15px] font-medium text-acr-ink"
                  }
                  data-testid="kereses-tovabb"
                >
                  {t("search.more")}
                </a>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  )
}
