"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import type { HianyzoLepes as Lepes } from "@lib/util/penztar-hianyzo-lepes"
import { BTN_PRIMARY } from "@modules/common/megjelenes"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

const SZOVEG = {
  address: ["checkoutPayment.needAddress", "checkoutPayment.needAddressLink"],
  delivery: [
    "checkoutPayment.needDelivery",
    "checkoutPayment.needDeliveryLink",
  ],
  payment: ["checkoutPayment.needPayment", "checkoutPayment.needPaymentLink"],
} as const

/** In the place of the order button while a step owes something: what is missing, and the way there. Never a grey button without a word. */
export default function HianyzoLepes({ lepes }: { lepes: Lepes }) {
  const t = useTranslate()
  const [mondat, gomb] = SZOVEG[lepes]
  return (
    <div
      className="flex flex-col items-start gap-y-3"
      data-testid="hianyzo-lepes"
    >
      <p role="status" className="text-[15px] leading-[22px] text-acr-ink">
        {t(mondat)}
      </p>
      <LocalizedClientLink
        href={`/checkout?step=${lepes}`}
        className={BTN_PRIMARY}
        data-testid="hianyzo-lepes-gomb"
      >
        {t(gomb)}
      </LocalizedClientLink>
    </div>
  )
}
