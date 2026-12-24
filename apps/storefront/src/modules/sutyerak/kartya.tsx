"use client"

import Image from "next/image"

import { useTranslate } from "@lib/i18n/use-translate"
import type { SutyerakKartya } from "@lib/sutyerak/szerzodes"
import { convertToLocale } from "@lib/util/money"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import PlaceholderImage from "@modules/common/icons/placeholder-image"

const forint = (amount: number) =>
  convertToLocale({ amount, currency_code: "huf" })

/**
 * A product the answer is about. Name, price and availability are the shop's, not the AI's. No „Kosárba" button: the design's
 * card has only the link, the cart button is on the product strip.
 */
export function Kartya({
  kartya,
  onMegnyit,
}: {
  kartya: SutyerakKartya
  /** The window closes when the visitor leaves for the product page from a phone. */
  onMegnyit: () => void
}) {
  const t = useTranslate()
  return (
    <div className="sk-kartya" data-testid="sutyerak-kartya">
      <div className="sk-kartya-fent">
        <span className="sk-kartya-kep">
          {kartya.kep ? (
            <Image src={kartya.kep} alt="" fill sizes="84px" quality={50} />
          ) : (
            <PlaceholderImage size={24} />
          )}
        </span>
        <div className="sk-kartya-adat">
          <strong>{kartya.nev}</strong>
          {/* a reduction is told as the product page tells it: the labelled, struck 30-day lowest price and the percent */}
          {kartya.ar && kartya.ar.eredeti !== null ? (
            <p className="sk-kartya-regi">
              {t("product.originalPrice")} <s>{forint(kartya.ar.eredeti)}</s>
            </p>
          ) : null}
          <div className="sk-kartya-ar">
            {kartya.ar ? (
              <span>
                <b>{forint(kartya.ar.most)}</b>
                {kartya.ar.eredeti !== null && kartya.ar.szazalek ? (
                  <small>-{kartya.ar.szazalek}%</small>
                ) : null}
              </span>
            ) : (
              <span />
            )}
            {kartya.rendelheto ? <em>{t("sutyerak.orderable")}</em> : null}
          </div>
        </div>
      </div>
      <LocalizedClientLink
        href={`/termek/${kartya.handle}`}
        className="sk-gombsor"
        onClick={onMegnyit}
      >
        {t("sutyerak.viewProduct")}
      </LocalizedClientLink>
    </div>
  )
}
