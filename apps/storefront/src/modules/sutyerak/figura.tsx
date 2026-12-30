"use client"

import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import { ablakNyitva, nezettTermek } from "@lib/sutyerak/allapot"

import { useAlsoHely } from "./also-hely"
import { elrejtes } from "./beszelgetes"
import { useTar, useTelefon } from "./hasznalat"
import { IkonKisX } from "./ikonok"
import { Rajz } from "./rajz"

/** The pages that are forms: sign-in, registration, the account, the password and address-verification pages, and the gift card purchase (the big figure covered its message field and amounts). */
const URLAP_LAP =
  /^\/[^/]+\/(account|ajandekkartya|elfelejtett-jelszo|uj-jelszo|verify-account)(\/|$)/

/**
 * The closed figure in the bottom right corner: it sits still; a tap opens the window, the X hides it. ON A PHONE'S FORM PAGE it
 * is a small button without the label and the X, and it is not there at all while the cookie banner is (the stylesheet): the
 * big figure covered the "forgotten password" link and the save button (Picasso 2026-12-28, row 2).
 */
export function Figura({ fokusz }: { fokusz: boolean }) {
  const t = useTranslate()
  const termek = useTar(nezettTermek)
  const telefon = useTelefon()
  const { hely, felreall } = useAlsoHely(termek ? (telefon ? 124 : 136) : 0)
  const gomb = useRef<HTMLButtonElement>(null)
  const utvonal = usePathname() ?? ""
  const kicsi = telefon && URLAP_LAP.test(utvonal)

  // the window was closed: the focus goes back to where it was opened from
  useEffect(() => {
    if (fokusz) gomb.current?.focus({ preventScroll: true })
  }, [fokusz])

  return (
    <div
      className={kicsi ? "sk-sarok sk-kicsi" : "sk-sarok"}
      data-testid="sutyerak-figura"
      data-felreall={felreall ? "igen" : undefined}
      style={hely ? { bottom: hely + 12 } : undefined}
    >
      <button
        ref={gomb}
        type="button"
        className="sk-nyit"
        // the name a screen reader hears holds the word on the button ("Kérdezz!"), so it can also be said aloud to press it
        aria-label={
          kicsi ? t("sutyerak.open") : `${t("sutyerak.badge")} Sutyerák`
        }
        onClick={() => ablakNyitva.legyen(true)}
      >
        <Rajz poz="pihen" />
        {kicsi ? null : <b aria-hidden="true">{t("sutyerak.badge")}</b>}
      </button>
      {kicsi ? null : (
        <button
          type="button"
          className="sk-rejt"
          aria-label={t("sutyerak.hide")}
          onClick={elrejtes}
        >
          <i>
            <IkonKisX />
          </i>
        </button>
      )}
    </div>
  )
}
