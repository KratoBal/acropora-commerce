import { translator, type Translate } from "@lib/i18n/dictionary"
import type { MarkaSor } from "@lib/util/marka-szuro"
import { szuroLinkRel } from "@lib/seo/szuro-link"

import { LINK } from "@modules/common/megjelenes"

import { JeloloNegyzet, szuroSorOsztaly } from "./jelolo-negyzet"

/**
 * A MARKA-LISTA (117:108): a kategorialap es a keresesi talalatok szurooszlopa
 * kozosen hasznalja. Kulon fajl, hogy a ket lap ugyanazt a sort rajzolja.
 */
/** Ennyi marka latszik alapbol; a tobbi egy natív lenyiloban, JS nelkul. */
export const MARKA_ELSO = 8

export default function MarkaLista({
  sorok,
  aktiv,
  link,
  t = translator("hu"),
  a2 = false,
}: {
  sorok: MarkaSor[]
  aktiv: string[]
  link: (id: string) => string
  /** The page's translator (Hungarian when the caller has none). */
  t?: Translate
  /** Az A v2 megjelenes (kapcsolo mogott): 24 px-es jelolo, 44 px-es sor. Hianyzik: a regi. */
  a2?: boolean
}) {
  const sor = (marka: MarkaSor) => {
    const be = aktiv.includes(marka.id)
    const href = link(marka.id)
    return (
      <li key={marka.id}>
        <a
          href={href}
          rel={szuroLinkRel(href)}
          aria-current={be ? "true" : undefined}
          className={szuroSorOsztaly(a2, be)}
        >
          <span className="flex min-w-0 items-center gap-2">
            <JeloloNegyzet be={be} a2={a2} />
            <span className="min-w-0">{marka.nev}</span>
          </span>
          <span className="shrink-0">{marka.szam}</span>
        </a>
      </li>
    )
  }
  const elso = sorok.slice(0, MARKA_ELSO)
  const tobbi = sorok.slice(MARKA_ELSO)
  return (
    <>
      <ul className="flex flex-col gap-2">{elso.map(sor)}</ul>
      {tobbi.length > 0 ? (
        <details>
          <summary
            className={
              a2
                ? `${LINK} flex min-h-[var(--touch)] cursor-pointer items-center font-text text-small`
                : "cursor-pointer text-[14px] leading-[22px] text-acr-ocean"
            }
          >
            {t("category.moreBrands", { count: tobbi.length })}
          </summary>
          <ul className="mt-2 flex flex-col gap-2">{tobbi.map(sor)}</ul>
        </details>
      ) : null}
    </>
  )
}
