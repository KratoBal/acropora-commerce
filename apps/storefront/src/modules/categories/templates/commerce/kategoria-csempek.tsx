import type { Translate } from "@lib/i18n/dictionary"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { KARTYA } from "@modules/common/megjelenes"

import type { Csempe } from "./kategoria-csempek.data"

/** A ralepett alkategoria-lista CSAK az egeres, asztali nezeten (a telefonon a csempe sima link, nincs lista). */
const RALEPES =
  "[@media(hover:hover)_and_(min-width:1024px)]:group-hover:block [@media(hover:hover)_and_(min-width:1024px)]:group-focus-within:block"

/**
 * A FO- ES KOZTES KATEGORIA CSEMPE-RACSA (Balazs UNAS-mintaja, acrobot 72432). A szerkezet a mintaje, a megjelenes a sajat tokenjeink: fehér kartya, nagy kep (4:3, a termekfoto egeszben),
 * a kategoria neve h3 szerepben, 4 oszlop asztalon, 2 telefonon, sok levego. ASZTALON a csempere allva (vagy a rajta allo fokusszal) az alkategoriak listaja nyilik a csempe alatt; TELEFONON
 * nincs lista, a csempe sima link. A kep nelkuli csempe nem rajzol kepet (nincs generalt kep), a nev es a link marad.
 */
export default function KategoriaCsempek({
  csempek,
  t,
}: {
  csempek: Csempe[]
  t: Translate
}) {
  if (csempek.length === 0) return null
  return (
    <ul
      className="grid grid-cols-2 gap-x-3 gap-y-5 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-8"
      aria-label={t("category.subcategories")}
      data-testid="kategoria-csempek"
    >
      {csempek.map((csempe) => (
        <li
          key={csempe.id}
          className="group relative"
          data-testid="kategoria-csempe"
        >
          <LocalizedClientLink
            href={csempe.href}
            className={`${KARTYA} flex h-full flex-col p-3 text-tk-ink transition-[box-shadow] duration-[var(--dur-base)] ease-[var(--ease-out)] hover:shadow-[var(--sh-hover)] focus-visible:outline-offset-[-3px]`}
          >
            <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-[var(--r-btn)] bg-tk-bg">
              {csempe.kep ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={csempe.kep}
                  alt=""
                  loading="lazy"
                  className="h-full w-full bg-white object-contain"
                  data-testid="kategoria-csempe-kep"
                />
              ) : null}
            </span>
            <span className="mt-3 block text-center font-text text-h3">
              {csempe.nev}
            </span>
          </LocalizedClientLink>
          {csempe.alkategoriak.length > 0 ? (
            <ul
              className={`absolute inset-x-0 top-full z-20 -mt-2 hidden rounded-b-[var(--r-card)] bg-tk-surface px-3 pb-3 pt-4 shadow-[var(--sh-hover)] ${RALEPES}`}
              data-testid="kategoria-csempe-alkategoriak"
            >
              {csempe.alkategoriak.map((alkategoria) => (
                <li key={alkategoria.id}>
                  <LocalizedClientLink
                    href={alkategoria.href}
                    className="flex min-h-[var(--touch)] items-center font-text text-body text-tk-ink hover:underline focus-visible:outline-offset-[-3px]"
                  >
                    {alkategoria.nev}
                  </LocalizedClientLink>
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
