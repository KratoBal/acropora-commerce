"use client"

import type { PenztarUzenetFajta } from "@lib/data/cookies"
import { useTranslate } from "@lib/i18n/use-translate"
import { useEffect, useRef } from "react"
import { dobozBe, mutasdADobozt } from "./doboz"

const MONDAT = {
  elengedve: "checkoutPayment.errNotPlacedReleased",
  elengedveKeves: "checkoutPayment.errNotEnoughStockReleased",
  sikertelen: "checkoutPayment.errNotPlacedHoldKept",
  leadva: "checkoutPayment.errOrderMadeNoPage",
  visszakerult: "checkoutPayment.pickupLinesBack",
  masikKosar: "checkoutPayment.otherCartStarted",
  masikKosarLevelNelkul: "checkoutPayment.otherCartStartedNoMail",
  masholNemSikerult: "checkoutPayment.elsewherePaymentFailed",
  masholElengedve: "checkoutPayment.elsewhereReleased",
  masholEllenorzes: "checkoutPayment.elsewhereChecking",
  arValtozott: "checkoutPayment.errPriceChanged",
} as const

/**
 * WHY THE CHECKOUT IS WHERE IT IS after a refused placement with a confirmed
 * card: said above whichever step is drawn (see `setPenztarUzenet`), and
 * brought into view, because the buyer was at the bottom of the page.
 */
export default function PenztarUzenet({
  fajta,
  nev,
}: {
  fajta: PenztarUzenetFajta | null
  /** the product of `elengedveKeves`; without it that message says the release only */
  nev?: string | null
}) {
  const t = useTranslate()
  const elem = useRef<HTMLParagraphElement>(null)
  const mondat = !fajta
    ? null
    : fajta !== "elengedveKeves"
      ? t(MONDAT[fajta])
      : nev
        ? t(MONDAT[fajta], { title: nev })
        : t(MONDAT.elengedve)
  useEffect(() => {
    if (!mondat || !elem.current) return
    mutasdADobozt(elem.current)
    return dobozBe({ mondat, elem: elem.current })
  }, [mondat])
  if (!fajta) return null
  return (
    <p
      ref={elem}
      role="alert"
      tabIndex={-1}
      className="mb-6 border border-red-700 bg-red-50 px-4 py-3 text-[14px] leading-[20px] text-red-700"
      data-testid="penztar-uzenet"
      data-penztar-uzenet=""
    >
      {mondat}
    </p>
  )
}
