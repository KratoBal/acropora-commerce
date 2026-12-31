"use client"

import { usePathname } from "next/navigation"
import Script from "next/script"
import { useEffect } from "react"

import {
  kulsoSzkriptBetoltve,
  kulsoSzkriptMehet,
} from "@lib/util/kulso-szkript"

/**
 * A widget szkriptje. A bolt eredeti beagyazasa egy `id="fbarat"` es `data-id` attributumu szkriptet szur be; ez ugyanazt a ket attributumot
 * adja, `next/script`-tel, a lap interaktivva valasa utan (`afterInteractive`), hogy a betoltest ne lassitsa. Zart lapon semmi.
 */
export default function WidgetSzkript({
  src,
  azonosito,
}: {
  src: string
  azonosito: string
}) {
  const utvonal = usePathname()
  const mehet = utvonal !== null && kulsoSzkriptMehet(utvonal, "widget")
  useEffect(() => {
    if (mehet) kulsoSzkriptBetoltve("widget")
  }, [mehet])
  if (!mehet) return null
  return (
    <Script
      id="fbarat"
      src={src}
      data-id={azonosito}
      strategy="afterInteractive"
    />
  )
}
