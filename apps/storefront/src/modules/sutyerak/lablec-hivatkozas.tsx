"use client"

import { useTranslate } from "@lib/i18n/use-translate"

import { beallitas, elohivas } from "./beszelgetes"
import { useTar } from "./hasznalat"

/**
 * „Kérdezd Sutyerákot" in the footer: opens the window, and brings back a hidden figure. Only where the chat itself is on
 * the page and switched on (the checkout and the OS preview never load its setting, so they never show the link).
 */
export function SutyerakLablecHivatkozas() {
  const t = useTranslate()
  const b = useTar(beallitas)
  if (!b?.be) return null
  return (
    <button
      type="button"
      className="txt-compact-small underline hover:text-terv-szoveg"
      style={{ color: "var(--terv-szoveg-halvany)" }}
      onClick={elohivas}
      data-testid="footer-sutyerak"
    >
      {t("sutyerak.open")}
    </button>
  )
}
