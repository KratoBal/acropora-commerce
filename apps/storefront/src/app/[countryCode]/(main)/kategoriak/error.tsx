"use client"

import { useEffect } from "react"

import { useCountrySegment } from "@lib/i18n/use-country-segment"
import { useTranslate } from "@lib/i18n/use-translate"
import { elavultLap } from "@lib/util/elavult-lap"
import { LINK } from "@modules/common/megjelenes"

import HibaHatar from "../error"

/**
 * THE ALL-CATEGORIES PAGE WHEN THERE IS NO GOOD COPY YET (card a0f0f728; a
 * later failed refresh keeps the last good page): one sentence and the search,
 * never an empty grid. A page left over from an older release is the general
 * boundary's case (only a reload helps there).
 */
export default function KategoriakHiba(props: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslate()
  const countryCode = useCountrySegment()
  const elavult = elavultLap(props.error)
  useEffect(() => {
    if (!elavult)
      console.error(
        "Kategoriak hiba:",
        props.error.digest ?? props.error.message,
      )
  }, [elavult, props.error])

  if (elavult) return <HibaHatar {...props} />
  return (
    <div
      className="mx-auto flex min-h-[50vh] max-w-[560px] flex-col items-center justify-center gap-4 px-4 py-12 font-acr-sans text-a2-ink"
      data-testid="kategoriak-hiba"
    >
      <h1 className="text-center text-[18px] font-semibold leading-[26px]">
        {t("categoryIndex.loadError")}
      </h1>
      <form
        role="search"
        action={`/${countryCode}/store`}
        method="get"
        className="flex w-full gap-2 border-b border-a2-line pb-1"
      >
        <label className="sr-only" htmlFor="kategoriak-hiba-kereso">
          {t("category.searchLabel")}
        </label>
        <input
          id="kategoriak-hiba-kereso"
          type="search"
          name="q"
          placeholder={t("category.searchPlaceholder")}
          className="h-[40px] min-w-0 flex-1 bg-transparent text-[15px] outline-none"
        />
        <button type="submit" className={`${LINK} text-[14px]`}>
          {t("search.searchLabel")}
        </button>
      </form>
      <button
        type="button"
        onClick={props.reset}
        className={`${LINK} text-[14px]`}
        data-testid="hiba-ujraprobalas"
      >
        {t("errorPage.retry")}
      </button>
    </div>
  )
}
