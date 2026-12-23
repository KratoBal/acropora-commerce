"use client"

import Link from "@modules/common/components/szandek-link"
import { usePathname } from "next/navigation"

import { szuroLinkRel } from "@lib/seo/szuro-link"

import { lapHref, type LapozoCel } from "./lap-href"

export function Pagination({
  page,
  totalPages,
  cel,
  "data-testid": dataTestid,
}: {
  page: number
  totalPages: number
  /**
   * A linkek nyilvanos alap-utja es query-je, a SZERVERTOL (`LapozoCel`).
   * FE-7: a `useSearchParams` egy statikus lapon a lapozot a HTML-bol kivenne,
   * a `usePathname` pedig a belso `_p` utat adhatna. Nelkule (regi hivo) a
   * mai cim, query nelkul.
   */
  cel?: LapozoCel
  "data-testid"?: string
}) {
  const pathname = usePathname()

  // Helper function to generate an array of numbers within a range
  const arrayRange = (start: number, stop: number) =>
    Array.from({ length: stop - start + 1 }, (_, index) => start + index)

  /*
    MINDEN LAP VALODI LINK (SEO frontend FE-1): a kereso csak `<a href>`-et
    kovet, egy `onClick`-es gombot nem, tehat a 2+. lap eddig csak a sitemapen at
    volt elerheto. Az aktualis lap nem link, hanem `aria-current` jelolesu szoveg.
  */
  const renderPageButton = (
    p: number,
    label: string | number,
    isCurrent: boolean,
  ) =>
    isCurrent ? (
      <span
        key={p}
        aria-current="page"
        className="txt-xlarge-plus text-ui-fg-base"
      >
        {label}
      </span>
    ) : (
      <Link
        key={p}
        href={lapHref(cel?.alap ?? pathname, cel?.keres ?? "", p)}
        rel={szuroLinkRel(lapHref(cel?.alap ?? pathname, cel?.keres ?? "", p))}
        className="txt-xlarge-plus text-ui-fg-muted hover:text-ui-fg-subtle"
      >
        {label}
      </Link>
    )

  // Function to render ellipsis
  const renderEllipsis = (key: string) => (
    <span
      key={key}
      className="txt-xlarge-plus text-ui-fg-muted items-center cursor-default"
    >
      ...
    </span>
  )

  // Function to render page buttons based on the current page and total pages
  const renderPageButtons = () => {
    const buttons = []

    if (totalPages <= 7) {
      // Show all pages
      buttons.push(
        ...arrayRange(1, totalPages).map((p) =>
          renderPageButton(p, p, p === page),
        ),
      )
    } else {
      // Handle different cases for displaying pages and ellipses
      if (page <= 4) {
        // Show 1, 2, 3, 4, 5, ..., lastpage
        buttons.push(
          ...arrayRange(1, 5).map((p) => renderPageButton(p, p, p === page)),
        )
        buttons.push(renderEllipsis("ellipsis1"))
        buttons.push(
          renderPageButton(totalPages, totalPages, totalPages === page),
        )
      } else if (page >= totalPages - 3) {
        // Show 1, ..., lastpage - 4, lastpage - 3, lastpage - 2, lastpage - 1, lastpage
        buttons.push(renderPageButton(1, 1, 1 === page))
        buttons.push(renderEllipsis("ellipsis2"))
        buttons.push(
          ...arrayRange(totalPages - 4, totalPages).map((p) =>
            renderPageButton(p, p, p === page),
          ),
        )
      } else {
        // Show 1, ..., page - 1, page, page + 1, ..., lastpage
        buttons.push(renderPageButton(1, 1, 1 === page))
        buttons.push(renderEllipsis("ellipsis3"))
        buttons.push(
          ...arrayRange(page - 1, page + 1).map((p) =>
            renderPageButton(p, p, p === page),
          ),
        )
        buttons.push(renderEllipsis("ellipsis4"))
        buttons.push(
          renderPageButton(totalPages, totalPages, totalPages === page),
        )
      }
    }

    return buttons
  }

  // Render the component
  return (
    <div className="flex justify-center w-full mt-12">
      <div className="flex gap-3 items-end" data-testid={dataTestid}>
        {renderPageButtons()}
      </div>
    </div>
  )
}
