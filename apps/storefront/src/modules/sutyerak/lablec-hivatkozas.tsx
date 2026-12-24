"use client"

import { useTranslate } from "@lib/i18n/use-translate"

import { beallitas, elohivas, szigetFent } from "./beszelgetes"
import { useTar } from "./hasznalat"

/**
 * „Kérdezd Sutyerákot" in the footer: opens the window, and brings back a hidden figure. Only where the chat itself is on
 * the page (`szigetFent`: not the checkout, not the OS preview) and switched on.
 */
export function SutyerakLablecHivatkozas() {
  const t = useTranslate()
  const b = useTar(beallitas)
  const fent = useTar(szigetFent)
  if (!b?.be || !fent) return null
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
