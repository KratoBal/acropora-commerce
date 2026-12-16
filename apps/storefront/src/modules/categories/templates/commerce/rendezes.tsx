"use client"

import { useParams, usePathname } from "next/navigation"

import { localeOf } from "@lib/i18n/locale"
import { translator } from "@lib/i18n/dictionary"
import { aktualisKeres } from "@lib/util/aktualis-keres"
import { teljesNavigacio } from "@lib/util/teljes-navigacio"

import {
  SortOptions,
  sortOptionsFor,
} from "@modules/store/components/refinement-list/sort-products"

/**
 * A RENDEZES VALASZTOJA (117:71): feher doboz, keret, 16 px felirat es nyil.
 *
 * Az opciok es a feliratuk a bolt meglevo rendezesebol jonnek, nem a
 * keretbol: a keret "Ajánlott sorrend" felirata olyan valogatast igerne, ami
 * nincs. Rendezes-valtaskor a lap az elso oldalra ugrik, kulonben a mar
 * lapozott allas egy masik sorrend kozepen nyilna ki.
 *
 * TELJES NAVIGACIO, NEM `router.push` (task commerce-kategoria-rendezes-lapozas, murena QA, merve a teszt kirakaton 2026-12-10): a
 * `?sortBy=` cimet a `next.config` `beforeFiles` atirasa egy MASIK utvonal-fara viszi (`/_szurt/...`, `belso-utvonalak.js`), es a
 * kliensoldali navigacio ezt nem tolti be: a cim atirodott, a lista a regi sorrendben maradt, csak ujratoltesre valtozott. A szurok
 * linkjei ugyanezert sima `<a>`-k (teljes betoltes); a rendezes ugyanigy megy.
 */
export default function CommerceRendezes({
  sortBy,
  a2 = false,
  relevancia = false,
}: {
  sortBy: SortOptions | "relevance"
  /**
   * A KERESESI LAP: az elso opcio a "Talalati sorrend" (rangsor), es az az alap, ha a cimben nincs `sortBy`. Valasztasakor a `sortBy` kikerul a cimbol.
   */
  relevancia?: boolean
  /**
   * AZ A v2 MEGJELENES (Picasso 72199: a rendezo szogletes, fekete szegelyu volt, mikozben a gombok, a chipek es a kartyak lekerekitettek): 44 px, 8 px sarok, --line szegely, tinta felirat. Hianyzik: a regi doboz
   * (50 px, szogletes), a regi oldalakon valtozatlan.
   */
  a2?: boolean
}) {
  const pathname = usePathname()
  // the language is the path's (`/hu/...`, `/en-hu/...`): the label follows it
  const t = translator(localeOf(String(useParams().countryCode ?? "hu")))

  const valtas = (ertek: string) => {
    // FE-7: a cimet itt olvassuk, nem `useSearchParams`-szal (`aktualis-keres.ts`).
    const params = aktualisKeres()
    if (ertek === "relevance") params.delete("sortBy")
    else params.set("sortBy", ertek)
    params.delete("page")
    params.delete("lapig")
    teljesNavigacio(`${pathname}?${params.toString()}`)
  }

  return (
    <label
      className={
        a2
          ? "relative flex h-[var(--touch)] items-center rounded-[var(--r-btn)] border border-tk-field bg-tk-surface hover:border-tk-field-hover focus-within:border-tk-focus focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:[outline-color:var(--focus)]"
          : "relative flex h-[50px] items-center border border-acr-slate bg-acr-white"
      }
    >
      <span className="sr-only">{t("sort.title")}</span>
      <select
        value={sortBy}
        onChange={(event) => valtas(event.target.value)}
        className={
          a2
            ? "my-[-1px] h-[var(--touch)] cursor-pointer appearance-none rounded-[var(--r-btn)] bg-transparent pl-[14px] pr-[40px] font-text text-body text-tk-ink outline-none"
            : "h-full appearance-none bg-transparent pl-[14px] pr-[40px] text-[16px] leading-[26px] text-acr-ink outline-none focus-visible:outline focus-visible:outline-2 focus-visible:[outline-color:var(--acr-color-heritage)]"
        }
        data-testid="commerce-rendezes"
      >
        {[
          ...(relevancia
            ? [{ value: "relevance", label: t("sort.relevance") }]
            : []),
          ...sortOptionsFor(t),
        ].map((opcio) => (
          <option key={opcio.value} value={opcio.value}>
            {opcio.label}
          </option>
        ))}
      </select>
      <span
        className={`pointer-events-none absolute right-[14px] text-[16px] ${a2 ? "text-tk-muted" : "text-acr-slate"}`}
        aria-hidden="true"
      >
        ⌄
      </span>
    </label>
  )
}
