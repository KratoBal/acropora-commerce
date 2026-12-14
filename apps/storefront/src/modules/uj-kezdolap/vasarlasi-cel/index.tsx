import { vasarlasiCel } from "@lib/data/uj-kezdolap"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

/**
 * THE GRID BY THE NUMBER OF TILES (acrobot 72200: "as many tiles as the real data has, an even grid, no orphan on a phone"): the tiles fill the row, never a fixed six columns with half of it empty.
 * 3 tiles are 3 columns on every size; 2 and 4 are an even grid on a phone and one row on a desktop; an odd count of 1 or 5 gets a last tile that spans both phone columns; 6 as before. Full class names (Tailwind
 * finds only literal strings).
 */
export function racsOsztaly(darab: number): string {
  const telefon = darab === 3 ? "grid-cols-3" : "grid-cols-2"
  const asztal =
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
  const arva =
    darab % 2 === 1 && darab !== 3
      ? " [&>li:last-child]:col-span-2 small:[&>li:last-child]:col-span-1"
      : ""
  return `${telefon} ${asztal}${arva}`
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
          <li key={csempe.kulcs}>
            <LocalizedClientLink
              href={`/categories/${csempe.handle}`}
              className="group relative block aspect-[4/3] overflow-hidden rounded-[6px] bg-[#06223d]"
              data-testid="uj-vasarlasi-cel-csempe"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={csempe.kep}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
              />
              <span className="absolute inset-x-0 top-0 bg-[#123550] px-3 py-2 text-center text-[13px] font-semibold text-white">
                {t(csempe.felirat)}
              </span>
            </LocalizedClientLink>
          </li>
        ))}
      </ul>
    </section>
  )
}
