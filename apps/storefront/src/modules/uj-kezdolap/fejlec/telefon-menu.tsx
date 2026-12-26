"use client"

import { useCallback, useEffect, useId, useRef, useState } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

/** One menu item as plain data (the server builds it from the category tree: the same items and targets as the category row). */
export type TelefonMenuPont = {
  felirat: string
  /** Where the item itself leads (its own page, or its first column). */
  href: string
  oszlopok: {
    cim: string
    href: string
    linkek: { nev: string; href: string }[]
  }[]
  osszes: { nev: string; href: string } | null
}

const FOKUSZALHATO =
  'a[href], button:not([disabled]), summary, input, [tabindex]:not([tabindex="-1"])'

const SOR =
  "flex min-h-[var(--touch)] items-center font-text text-nav text-tk-ink focus-visible:outline-offset-[-3px]"

/**
 * THE HAMBURGER MENU OF THE A v2 HEADER ON PHONES (acrobot 72166/72200; Picasso's list: "no menu button on a phone, the customer reaches the categories only by scrolling the row"). A 44 px button opens a
 * FULL-SCREEN PANEL with the shop's categories: the "Termékeink" link, every menu item (an item with columns opens as an accordion: its columns' titles are links, under them the category links, then the
 * "all" link), and the account. Only on phones (`small:hidden`); from the desktop breakpoint the dropdown menu and the category row do their jobs.
 *
 * It is a dialog: it takes the focus (the close button), keeps the Tab key inside, closes on Escape, on the close button and on every link, gives the focus back to the button, and locks the page's scroll while open.
 * The accordion is the browser's own `details`/`summary` (keyboard and screen reader work without script). The categories come from the server as plain data.
 */
export function TelefonMenu({ pontok }: { pontok: TelefonMenuPont[] }) {
  const t = useTranslate()
  const [nyitva, setNyitva] = useState(false)
  const panelId = useId()
  const gomb = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const bezar = useCallback(() => {
    setNyitva(false)
    gomb.current?.focus()
  }, [])

  useEffect(() => {
    if (!nyitva) return
    const elozo = document.body.style.overflow
    document.body.style.overflow = "hidden"
    panel.current?.querySelector<HTMLElement>("[data-bezar]")?.focus()
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        bezar()
        return
      }
      if (e.key !== "Tab" || !panel.current) return
      // a zart `details` tartalma nem fokuszalhato (csak a sajat `summary`-ja): a bongeszo-fuggetlen szuro (nem `offsetParent`, az a tesztkornyezetben mindig null)
      const lista = Array.from(
        panel.current.querySelectorAll<HTMLElement>(FOKUSZALHATO),
      ).filter((el) => {
        const zart = el.closest("details:not([open])")
        return !zart || (el.tagName === "SUMMARY" && el.parentElement === zart)
      })
      if (lista.length === 0) return
      const elso = lista[0]!
      const utolso = lista[lista.length - 1]!
      if (e.shiftKey && document.activeElement === elso) {
        e.preventDefault()
        utolso.focus()
      } else if (!e.shiftKey && document.activeElement === utolso) {
        e.preventDefault()
        elso.focus()
      }
    }
    document.addEventListener("keydown", billentyu)
    return () => {
      document.removeEventListener("keydown", billentyu)
      document.body.style.overflow = elozo
    }
  }, [nyitva, bezar])

  return (
    <div className="small:hidden">
      <button
        ref={gomb}
        type="button"
        className="flex h-11 w-11 items-center justify-center rounded-[var(--r-btn)] text-white"
        aria-expanded={nyitva}
        aria-controls={panelId}
        aria-label={t("header.mobile.openMenu")}
        onClick={() => setNyitva(true)}
        data-testid="uj-telefon-menu-gomb"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <div
        id={panelId}
        ref={panel}
        hidden={!nyitva}
        role="dialog"
        aria-modal="true"
        aria-label={t("header.mainMenu")}
        className="fixed inset-0 z-[60] overflow-y-auto bg-tk-surface font-text text-tk-ink"
        data-testid="uj-telefon-menu-panel"
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-tk-line bg-tk-surface px-4">
          <span className="font-text text-h3">{t("header.mainMenu")}</span>
          <button
            type="button"
            data-bezar
            className="flex h-11 w-11 items-center justify-center rounded-[var(--r-btn)]"
            aria-label={t("header.mobile.closeMenu")}
            onClick={bezar}
            data-testid="uj-telefon-menu-bezar"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <nav aria-label={t("header.mainMenu")} className="px-4 pb-8">
          <ul className="divide-y divide-tk-line">
            <li>
              <LocalizedClientLink
                href="/store"
                className={`${SOR} font-semibold`}
                onClick={bezar}
                data-testid="uj-telefon-termekeink"
              >
                {t("ujKezdolap.allProducts")}
              </LocalizedClientLink>
            </li>
            {pontok.map((pont) => {
              const vanAlmenu = pont.oszlopok.some((o) => o.linkek.length > 0)
              return (
                <li key={pont.felirat}>
                  {vanAlmenu ? (
                    <details className="group">
                      <summary
                        className={`${SOR} cursor-pointer list-none justify-between [&::-webkit-details-marker]:hidden`}
                      >
                        {pont.felirat}
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          className="transition-transform duration-[var(--dur-base)] group-open:rotate-180"
                        >
                          <path d="M3 6l5 5 5-5" />
                        </svg>
                      </summary>
                      <div className="pb-3 pl-3">
                        {pont.oszlopok.map((oszlop) => (
                          <div key={oszlop.href} className="pb-2">
                            <LocalizedClientLink
                              href={oszlop.href}
                              className={`${SOR} font-semibold`}
                              onClick={bezar}
                            >
                              {oszlop.cim}
                            </LocalizedClientLink>
                            <ul>
                              {oszlop.linkek.map((link) => (
                                <li key={link.href}>
                                  <LocalizedClientLink
                                    href={link.href}
                                    className={`${SOR} pl-3 text-body text-tk-muted`}
                                    onClick={bezar}
                                  >
                                    {link.nev}
                                  </LocalizedClientLink>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                        {pont.osszes ? (
                          <LocalizedClientLink
                            href={pont.osszes.href}
                            className={`${SOR} font-semibold`}
                            onClick={bezar}
                          >
                            {/* the OS text may carry the arrow itself: one, never two */}
                            {pont.osszes.nev.replace(/\s*→\s*$/, "")} →
                          </LocalizedClientLink>
                        ) : null}
                      </div>
                    </details>
                  ) : (
                    <LocalizedClientLink
                      href={pont.href}
                      className={SOR}
                      onClick={bezar}
                    >
                      {pont.felirat}
                    </LocalizedClientLink>
                  )}
                </li>
              )
            })}
            <li>
              <LocalizedClientLink
                href="/account"
                className={SOR}
                onClick={bezar}
              >
                {t("header.account")}
              </LocalizedClientLink>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  )
}
