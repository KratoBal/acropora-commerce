"use client"

import Link from "next/link"
import { useParams, usePathname } from "next/navigation"
import { useSyncExternalStore } from "react"

import { translator } from "@lib/i18n/dictionary"
import { localeOf, parseSegment } from "@lib/i18n/locale"
import { menuPontjai } from "@lib/util/menu-tar"
import { BTN_PRIMARY, BTN_SECONDARY } from "@modules/common/megjelenes"

/**
 * THE "NO SUCH PAGE" BODY (the four `not-found.tsx` files), in the page's language.
 *
 * Next hands a `not-found` file no route params, so the language is read on the client: the `countryCode` route param inside the
 * `[countryCode]` routes, and the first path segment where there is no param (the root `app/not-found.tsx`, for a path that
 * matched no route at all). An unknown first segment is Hungarian, as everywhere else (`localeOf`). The link goes to the home page
 * of the same language: `/en-hu` on an English path, `/` otherwise. The tab title and description of these pages are the static
 * `metadata` of the files (a `not-found` file cannot read the path there); they stay language-neutral ("404") and Hungarian.
 *
 * `cart` is the sentence of the missing-cart page (a cart that is gone), the same frame.
 */
export default function NincsOldal({ kosar = false }: { kosar?: boolean }) {
  const params = useParams()
  const pathname = usePathname()
  const countryCode =
    typeof params?.countryCode === "string" ? params.countryCode : null
  const segment = countryCode ?? (pathname ?? "").split("/")[1] ?? ""
  const t = translator(localeOf(segment))
  // the home link of the same language: inside `[countryCode]` the segment is a real one; at the root only an English one is trusted
  const home =
    countryCode || parseSegment(segment).locale !== "hu" ? `/${segment}` : "/"

  const orszag =
    countryCode ??
    (parseSegment(segment).locale !== "hu" ? (segment as string) : "hu")
  // the header's own points, without the "coming soon" pages: at most four
  const kategoriak = useSyncExternalStore(
    menuPontjai.figyel,
    menuPontjai.most,
    menuPontjai.kezdo,
  )
    .filter((p) => !p.href.includes("/hamarosan/"))
    .slice(0, 4)

  /* THE SHOP'S OWN LOOK (Picasso 2026-12-28, row 4): a visitor from an old link sees this first. Near the top, the title as on
     the other pages, the way home as the main button, then the search and the main categories. */
  return (
    <div
      className="mx-auto flex w-full max-w-[640px] flex-col items-center gap-5 px-4 pb-16 pt-10 text-center font-text small:pt-16"
      data-testid="nincs-oldal"
    >
      <h1 className="text-h1 text-tk-ink">{t("notFound.title")}</h1>
      <p className="text-body text-tk-muted">
        {t(kosar ? "notFound.cartText" : "notFound.text")}
      </p>
      <Link className={BTN_PRIMARY} href={home}>
        {t("notFound.back")}
      </Link>
      <form
        action={`/${orszag}/store`}
        method="get"
        role="search"
        className="flex w-full gap-2"
        data-testid="nincs-oldal-kereso"
      >
        <input
          type="search"
          name="q"
          aria-label={t("notFound.search")}
          placeholder={t("notFound.search")}
          className="h-[var(--touch)] min-w-0 flex-1 rounded-[var(--r-btn)] border border-tk-field bg-tk-surface px-3 text-body text-tk-ink"
        />
        <button type="submit" className={BTN_SECONDARY}>
          {t("notFound.searchButton")}
        </button>
      </form>
      {kategoriak.length ? (
        <ul
          className="flex flex-wrap justify-center gap-2"
          data-testid="nincs-oldal-kategoriak"
        >
          {kategoriak.map((k) => (
            <li key={k.href}>
              <Link className={BTN_SECONDARY} href={`/${orszag}${k.href}`}>
                {k.felirat}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
