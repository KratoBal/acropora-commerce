"use client"

import type { MouseEvent, ReactNode } from "react"

import { teljesNavigacio } from "@lib/util/teljes-navigacio"

/**
 * A "TOVABBI TERMEKEK" GOMBJA (task commerce-kategoria-rendezes-lapozas). Egy sima link a kovetkezo lapra (`?page=N`): JS nelkul
 * es a keresonek ez marad. JS-sel, ha a lista halmozhato (`halmozoHref`), egy sima kattintas a halmozott listara visz
 * (`?lapig=N#kartya-M`, `halmozott-lap.ts`): a mar latott termekek megmaradnak, a lap az elso ujra ugrik. Modosito billentyuvel
 * (uj lap, uj ablak) es nem bal gombbal a bongeszo dont, mint egy linknel.
 */
export default function TovabbiGomb({
  href,
  halmozoHref,
  rel,
  className,
  children,
}: {
  href: string
  halmozoHref: string | null
  rel?: string
  className?: string
  children: ReactNode
}) {
  const kattintas = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      !halmozoHref ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    event.preventDefault()
    teljesNavigacio(halmozoHref)
  }
  return (
    <a
      href={href}
      rel={rel}
      className={className}
      data-testid="category-more-products"
      onClick={kattintas}
    >
      {children}
    </a>
  )
}
