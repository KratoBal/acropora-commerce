import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import type { OszlopSor } from "./sorok"

/** A BAL OLDALI KATEGORIA-OSZLOP (A v2): a sorok a valodi kategoriak darabszammal, a hivatkozasuk a kategoria-lap; alul az "Osszes kategoria" oldal. */
export default function KategoriaOszlop({
  sorok,
  countryCode,
}: {
  sorok: readonly OszlopSor[]
  countryCode: string
}) {
  if (sorok.length === 0) return null
  const t = translator(localeOf(countryCode))
  return (
    <nav
      aria-label={t("ujKezdolap.categoriesTitle")}
      className="hidden rounded-[4px] border border-a2-line bg-white p-3 text-a2-ink small:block"
      data-testid="uj-kategoria-oszlop"
    >
      <p className="px-2 pb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-a2-slate">
        {t("ujKezdolap.categoriesTitle")}
      </p>
      <ul>
        {sorok.map((sor) => (
          <li key={sor.id}>
            <LocalizedClientLink
              href={`/categories/${sor.handle}`}
              className="flex min-h-[44px] items-center justify-between gap-3 px-2 text-[14px] font-medium hover:bg-[#f2f5f8]"
            >
              <span className="min-w-0 py-1 leading-snug">{sor.nev}</span>
              <span className="shrink-0 text-[12px] text-a2-slate">
                {sor.darab}
              </span>
            </LocalizedClientLink>
          </li>
        ))}
      </ul>
      {/* a legalso sor mindig az "Osszes kategoria" oldal (card adf9ee85): ami az oszlopba nem fer vagy nincs jelolve, ott all */}
      <LocalizedClientLink
        href="/kategoriak"
        className="mt-1 flex min-h-[44px] items-center border-t border-a2-line px-2 text-[14px] font-semibold text-a2-ocean hover:bg-[#f2f5f8]"
        data-testid="uj-kategoria-oszlop-osszes"
      >
        {t("headerText.allCategories")}
      </LocalizedClientLink>
    </nav>
  )
}
