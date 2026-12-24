"use client"

import { boltiNyitva, CEG } from "@lib/ceg"
import { useLocale, useTranslate } from "@lib/i18n/use-translate"

import { IkonLevel, IkonTelefon } from "./ikonok"

/** „Kérdezd a kollégáinkat": the shop's phone, address and open days, from the one source the footer uses (`lib/ceg`). */
export function KollegaDoboz() {
  const t = useTranslate()
  const locale = useLocale()
  return (
    <div className="sk-kollega" data-testid="sutyerak-kollega">
      <p className="sk-kollega-cim">{t("sutyerak.colleaguesTitle")}</p>
      <small>{boltiNyitva(locale)}</small>
      <a href={`tel:${CEG.telefon.replace(/[^+\d]/g, "")}`}>
        <IkonTelefon />
        {CEG.telefon}
      </a>
      <a href={`mailto:${CEG.email}`}>
        <IkonLevel />
        {CEG.email}
      </a>
    </div>
  )
}
