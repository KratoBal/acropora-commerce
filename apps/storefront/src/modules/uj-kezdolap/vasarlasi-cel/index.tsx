import { vasarlasiCel } from "@lib/data/uj-kezdolap"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

/**
 * THE ROW'S LAYOUT BY SIZE (acrobot 72200: "as many tiles as the real data has, an even grid"; Picasso 72215: three columns at 390 px are too narrow, the photos hardly show): ON A PHONE a horizontally scrolling row
 * (scroll-snap, 150 px square tiles; the next one peeks out from the edge, which says it scrolls), FROM THE DESKTOP BREAKPOINT an even grid with one column per tile (3 tiles = 3 columns, up to six). Full class names
 * (Tailwind finds only literal strings).
 */
export function racsOsztaly(darab: number): string {
  const oszlop =
    darab >= 6
      ? "small:grid-cols-6"
      : darab === 5
        ? "small:grid-cols-5"
        : darab === 4
          ? "small:grid-cols-4"
          : darab === 3
            ? "small:grid-cols-3"
            : darab === 2
              ? "small:grid-cols-2"
              : "small:grid-cols-1"
  return `flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 small:grid small:snap-none small:overflow-visible small:pb-0 ${oszlop}`
}

/**
 * THE "VASARLASI CEL SZERINT" ROW OF THE A v2 HOMEPAGE (card e9517f61; the v2 mockup, Balázs via acrobot 71662): up to six photo tiles, each with its goal on a navy
 * bar, leading to the matching category of the shop (`lib/data/uj-kezdolap.ts`, `csempek.ts`). Absent when no tile has a category and a photo.
 */
export default async function VasarlasiCel({
  countryCode,
}: {
  countryCode: string
}) {
  const csempek = await vasarlasiCel(countryCode)
  if (csempek.length === 0) return null
  const t = await vevoiForditas(localeOf(countryCode))
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-vasarlasi-cel"
    >
      <h2 className="font-text text-h2 text-tk-ink">
        {t("ujKezdolap.goalTitle")}
      </h2>
      <ul className={`mt-4 grid gap-3 ${racsOsztaly(csempek.length)}`}>
        {csempek.map((csempe) => (
          <li
            key={csempe.kulcs}
            className="w-[150px] shrink-0 snap-start small:w-auto"
          >
            <LocalizedClientLink
              href={`/categories/${csempe.handle}`}
              className="group relative block aspect-square overflow-hidden rounded-[var(--r-card)] bg-[#06223d] small:aspect-[4/3]"
              data-testid="uj-vasarlasi-cel-csempe"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={csempe.kep}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
              />
              {/* A FELIRAT A KEP ALJAN, SOTET ATMENETEN (Picasso 72215): nem kulon sav, igy a kep egesz magassaga latszik, a feher 14 px felirat kontrasztjat az atmenet adja */}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-3 pb-3 pt-10 font-text text-body font-semibold text-white">
                {t(csempe.felirat)}
              </span>
            </LocalizedClientLink>
          </li>
        ))}
      </ul>
    </section>
  )
}
