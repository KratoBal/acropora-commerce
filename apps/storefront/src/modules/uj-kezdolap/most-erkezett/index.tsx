import { mostErkezett } from "@lib/data/uj-kezdolap"
import { getRegion } from "@lib/data/regions"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { LINK } from "@modules/common/megjelenes"
import UjTermekKartya from "@modules/uj-kezdolap/termek-kartya"

import { rovidNap } from "./valogatas"

/**
 * A "MOST ERKEZETT" SOR (A v2): az elo allat kategoriak legujabb termekei, a megszokott termekkartyaval (ar, egyedi darab jelveny). A DATUM A LETREHOZASE, nem a beerkezesi nap (az az e4352fe7
 * kartya, ma nincs a termekhez kotve), ezert a felirat "Uj a boltban", nem "Beerkezett ...". Ha nincs mit mutatni, a sor nem jelenik meg.
 */
export default async function MostErkezett({
  countryCode,
}: {
  countryCode: string
}) {
  const [region, termekek] = await Promise.all([
    getRegion(countryCode),
    mostErkezett(countryCode),
  ])
  if (!region || termekek.length === 0) return null
  const locale = localeOf(countryCode)
  const t = translator(locale)
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-most-erkezett"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-text text-h2 text-tk-ink">
          {t("ujKezdolap.arrivalsTitle")}
          <span className="ml-3 font-text text-small font-normal text-tk-muted">
            {t("ujKezdolap.arrivalsHint")}
          </span>
        </h2>
        <LocalizedClientLink
          href="/store?sortBy=created_at"
          className={`${LINK} erintocel font-text text-small`}
        >
          {t("ujKezdolap.arrivalsAll")} →
        </LocalizedClientLink>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-6">
        {termekek.map(({ termek, erkezett }, i) => (
          <li key={termek.id} className="relative">
            <span className="absolute left-2 top-2 z-10 rounded-[var(--r-pill)] bg-tk-ok px-2.5 py-0.5 font-text text-label text-white">
              {erkezett
                ? t("ujKezdolap.arrivedOn", {
                    date: rovidNap(erkezett, locale === "hu" ? "hu" : "en"),
                  })
                : t("ujKezdolap.newBadge")}
            </span>
            <UjTermekKartya product={termek} elso={i === 0} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  )
}
