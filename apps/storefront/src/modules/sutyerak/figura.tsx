"use client"

import { useEffect, useRef } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import { ablakNyitva, nezettTermek } from "@lib/sutyerak/allapot"

import { useAlsoHely } from "./also-hely"
import { elrejtes } from "./beszelgetes"
import { useTar, useTelefon } from "./hasznalat"
import { IkonKisX } from "./ikonok"
import { Rajz } from "./rajz"

/** The closed figure in the bottom right corner: it sits still; a tap opens the window, the X hides it. */
export function Figura({ fokusz }: { fokusz: boolean }) {
  const t = useTranslate()
  const termek = useTar(nezettTermek)
  const telefon = useTelefon()
  const { hely, felreall } = useAlsoHely(termek ? (telefon ? 124 : 136) : 0)
  const gomb = useRef<HTMLButtonElement>(null)

  // the window was closed: the focus goes back to where it was opened from
  useEffect(() => {
    if (fokusz) gomb.current?.focus({ preventScroll: true })
  }, [fokusz])

  return (
    <div
      className="sk-sarok"
      data-testid="sutyerak-figura"
      data-felreall={felreall ? "igen" : undefined}
      style={hely ? { bottom: hely + 12 } : undefined}
    >
      <button
        ref={gomb}
        type="button"
        className="sk-nyit"
        aria-label={t("sutyerak.open")}
        onClick={() => ablakNyitva.legyen(true)}
      >
        <Rajz poz="pihen" />
        <b aria-hidden="true">{t("sutyerak.badge")}</b>
      </button>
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
    </div>
  )
}
