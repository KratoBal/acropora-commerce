import { vasarlasiCel } from "@lib/data/uj-kezdolap"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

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
      <h2 className="text-[22px] font-semibold text-[#1b2733]">
        {t("ujKezdolap.goalTitle")}
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-6">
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
