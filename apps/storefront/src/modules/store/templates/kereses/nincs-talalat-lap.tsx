import {
  listCategoryIdsWithDescendants,
  listNonEmptyRootCategories,
} from "@lib/data/categories"
import { listProducts } from "@lib/data/products"
import { getRegion } from "@lib/data/regions"
import { translator } from "@lib/i18n/dictionary"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { KARTYA } from "@modules/common/megjelenes"
import { localeOf } from "@lib/i18n/locale"
import { fejlecMenuPontok } from "@lib/util/fejlec-menu-pontok"
import { keresesCim } from "@lib/util/kereses-talalatok"
import {
  KERESES_TIPPEK,
  kategoriaKartyak,
  type KategoriaKartya,
} from "@lib/util/kereses-ures"
import { A2_BEMENET, A2_CIM, A2_LAP, A2_MEZO } from "./a2-osztalyok"

/**
 * A "NINCS TALALAT" LAP (P2, 4b), a handoff CANONICAL "Search / No results /
 * Desktop" kerete szerint: 253:57.
 *
 * Akkor all, ha a kereso vegpont NULLA talalatot adott (a szurokkel kiurult
 * talalati lap nem ez: ott van mit visszavonni). Ami a keretbol kimaradt vagy
 * mast mond, a `docs/P2-SEARCH.md` sorolja fel.
 */

/**
 * A kartyak termekszama: a gyokereke a fejlec mar lekert szamaibol, a menu
 * alkategoria-pontjae (Vízkezelés) egy `limit: 1` lekeressel a reszfara. Ha
 * a szamolas hibazik, a kartya szam nelkul all, nem nullaval.
 */
async function kartyaSzam(
  kartya: KategoriaKartya,
  szamok: Map<string, number>,
  countryCode: string,
): Promise<number | undefined> {
  const kesz = szamok.get(kartya.id)
  if (kesz !== undefined) return kesz
  try {
    const ids = await listCategoryIdsWithDescendants(kartya.id)
    const { response } = await listProducts({
      queryParams: { category_id: ids, limit: 1, fields: "id" },
      countryCode,
    })
    return response.count
  } catch {
    return undefined
  }
}

export default async function NincsTalalatLap({
  kereses,
  countryCode,
  elerhetetlen = false,
}: {
  kereses: string
  countryCode: string
  /** A kereso vegpont nem valaszolt: a lap azt mondja, hogy a kereses most nem erheto el, nem azt, hogy nincs ilyen termek (V3). */
  elerhetetlen?: boolean
}) {
  const t = translator(localeOf(countryCode))
  // the A v2 look, behind the same switch as the results
  const a2 = a2Aktiv(process.env)
  const region = await getRegion(countryCode).catch(() => null)
  const menuAdat = region
    ? await listNonEmptyRootCategories().catch(() => null)
    : null
  const gyokerek = menuAdat?.gyokerek ?? []
  const kartyak = kategoriaKartyak(fejlecMenuPontok(gyokerek), gyokerek)
  const szamok = await Promise.all(
    kartyak.map((k) =>
      kartyaSzam(k, menuAdat?.szamok ?? new Map(), countryCode),
    ),
  )

  return (
    <div
      className={a2 ? A2_LAP : "bg-acr-shell font-acr-sans"}
      data-testid="kereses-lap"
    >
      <div
        className={`mx-auto flex max-w-[1440px] flex-col gap-3 px-4 pb-16 small:gap-[18px] ${a2 ? "pt-6 small:px-16" : "pt-[18px] small:px-[56px] small:pt-[34px]"}`}
      >
        {/* FEJ (253:73-253:77): felulcim, cim, a mezo a kerdessel. */}
        <div className="flex flex-col gap-[18px]">
          {a2 ? null : (
            <p className="hidden text-[10.5px] font-semibold uppercase leading-[14px] tracking-[1.2px] text-acr-heritage small:block">
              {t("search.eyebrow")}
            </p>
          )}
          <h1
            className={
              a2
                ? A2_CIM
                : "text-[26px] font-semibold leading-[34px] text-acr-ink small:text-[38px] small:leading-[50px]"
            }
            data-testid="store-page-title"
          >
            {t(
              elerhetetlen
                ? "search.unavailableTitle"
                : "search.noResultsTitle",
            )}
          </h1>
        </div>
        <form
          action={`/${countryCode}/store`}
          method="get"
          className={
            a2
              ? A2_MEZO
              : "flex h-[48px] items-center gap-[10px] border border-acr-line bg-acr-white px-3 small:h-[54px] small:px-[14px] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:[outline-color:var(--acr-color-heritage)]"
          }
        >
          <span
            className={
              a2
                ? "text-[17px] leading-[22px] text-tk-muted"
                : "text-[17px] leading-[22px] text-acr-heritage small:text-[18px] small:leading-[23px]"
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
                : "h-full min-w-0 flex-1 bg-transparent text-[14px] leading-[18px] text-acr-ink outline-none small:text-[15px] small:leading-[20px]"
            }
          />
        </form>

        {/*
          URES ALLAPOT (253:78): cim, tanacs, tipp-szavak, segitseg. A kerdest
          a mezo mutatja, a tanacs nem ismetli. A tanacs mondata MERVE igaz: a
          vegpont a nevet, a leirast es a cikkszamot nezi, es 2026-09-29-en
          "Triton" 76, "Amphiprion" 13, egy cikkszam 1 talalatot adott.
        */}
        <section
          className={`flex flex-col items-start gap-[10px] p-[14px] small:items-center small:gap-3 small:px-7 small:py-7 small:text-center ${a2 ? KARTYA : "border border-acr-line bg-acr-white"}`}
          data-testid="kereses-nincs-talalat"
          aria-labelledby="kereses-nincs-talalat-cim"
        >
          <h2
            id="kereses-nincs-talalat-cim"
            className="text-[18px] font-semibold leading-[23px] text-acr-ink small:text-[26px] small:leading-[34px]"
          >
            {t(
              elerhetetlen
                ? "search.unavailableHeading"
                : "search.noResultsHeading",
            )}
          </h2>
          <p className="max-w-[574px] text-[12.5px] leading-[18px] text-acr-slate small:text-[14px]">
            {t(
              elerhetetlen
                ? "search.unavailableAdvice"
                : "search.noResultsAdvice",
            )}
          </p>
          <ul
            className="flex flex-wrap gap-[6px] small:justify-center small:gap-[10px]"
            aria-label={t("search.tipsLabel")}
            data-testid="kereses-tippek"
          >
            {KERESES_TIPPEK.map((szo) => (
              <li key={szo}>
                <a
                  href={keresesCim({ q: szo })}
                  className="flex h-[27px] items-center bg-acr-mist px-2 text-[11.5px] font-medium leading-[15px] text-acr-ink small:h-[30px] small:px-[10px] small:text-[12.5px] small:leading-[16px]"
                >
                  {szo}
                </a>
              </li>
            ))}
          </ul>
          <a
            href={`/${countryCode}/hamarosan/szakerto`}
            className="hidden h-[44px] w-full max-w-[280px] items-center justify-center border small:flex border-acr-heritage text-[13.5px] font-semibold leading-[18px] text-acr-ink"
            data-testid="kereses-segitseg"
          >
            {t("search.help")}
          </a>
        </section>

        {/*
          KATEGORIAK (253:94; mobilon 254:130 lista, felulcimmel): a keret "Népszerű kategóriák" cime nepszeruseget
          allitana, arra nincs adat. A kartyak a fejlec menujenek azon pontjai,
          amelyeknek van oldala, a menu sorrendjeben.
        */}
        {kartyak.length > 0 ? (
          <section
            className="flex flex-col gap-3 small:gap-[18px] small:pt-[18px]"
            aria-labelledby="kereses-kategoriak-cim"
          >
            <h2
              id="kereses-kategoriak-cim"
              className="text-[18px] font-semibold leading-[23px] text-acr-ink small:text-[22px] small:leading-[29px]"
            >
              {t("search.categories")}
            </h2>
            <ul
              className="grid grid-cols-1 gap-3 small:grid-cols-2 medium:grid-cols-4"
              data-testid="kereses-kategoriak"
            >
              {kartyak.map((kartya, i) => (
                <li key={kartya.id}>
                  <a
                    href={`/${countryCode}/categories/${kartya.handle}`}
                    className="flex flex-col gap-[3px] py-[9px] small:h-[110px] small:gap-[5px] small:border small:border-acr-line small:bg-acr-white small:p-4 small:hover:border-acr-slate"
                  >
                    <span className="text-[9.5px] font-semibold uppercase leading-[12px] tracking-[0.8px] text-acr-heritage small:hidden">
                      {t("search.category")}
                    </span>
                    <span className="text-[13.5px] font-semibold leading-[18px] text-acr-ink small:text-[15px] small:leading-[20px]">
                      {kartya.felirat}
                    </span>
                    {szamok[i] !== undefined ? (
                      <span className="text-[11.8px] leading-[15px] text-acr-slate small:text-[12.5px] small:leading-[16px]">
                        {t("search.productCount", { count: szamok[i] })}
                      </span>
                    ) : null}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  )
}
