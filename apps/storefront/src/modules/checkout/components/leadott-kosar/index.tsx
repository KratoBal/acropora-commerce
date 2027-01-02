"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import { hibaSzoveg } from "@lib/util/penztar-hiba"
import { kosarMarLeadva } from "@modules/checkout/components/payment-button/kosar-mar-leadva"
import { unstable_rethrow, useParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"

/**
 * WHAT THE CART AND CHECKOUT PAGES SHOW FOR A CART THAT IS ALREADY AN ORDER: it goes on to the confirmation, through the
 * same server action the pay button uses (it reads the cart from the cookie, sets the viewing cookie and redirects).
 */
export default function LeadottKosar() {
  const t = useTranslate()
  const { countryCode } = useParams()
  const [hiba, setHiba] = useState<string | null>(null)
  const indult = useRef(false)

  useEffect(() => {
    if (indult.current) return
    indult.current = true
    kosarMarLeadva(String(countryCode))
      .then((allas) => {
        if (allas.hiba) setHiba(hibaSzoveg(t, allas.hiba))
        else if (!allas.leadva) setHiba(t("checkoutPayment.errOrderFailed"))
      })
      .catch((dobott) => {
        // a successful answer ends in a redirect, which Next throws
        unstable_rethrow(dobott)
        setHiba(t("checkoutPayment.errOrderFailed"))
      })
  }, [countryCode, t])

  return (
    <div
      className="content-container py-12 text-[15px] text-acr-ink"
      role="status"
      data-testid="leadott-kosar"
    >
      {hiba ?? t("checkoutPayment.orderAlreadyPlaced")}
    </div>
  )
}
