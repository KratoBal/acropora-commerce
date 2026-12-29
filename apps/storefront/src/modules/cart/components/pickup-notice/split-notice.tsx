import type { HttpTypes } from "@medusajs/types"

import { boltiAtvetelAKosaron } from "@lib/data/kosar-atvetel"
import { szallitasiOsztalyValasz } from "@lib/data/product-shipping"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"

import {
  SHOP_ADDRESS,
  SHOP_HOURS,
  SPLIT_LEAD,
  SPLIT_PAYMENT,
  SPLIT_PICKUP,
  SPLIT_REASON,
  SPLIT_TITLE,
  type SplitFizetes,
} from "./pickup-notice"
import { KARTYA } from "@modules/common/megjelenes"

/**
 * A KÉT RENDELÉS SÁVJA A KOSÁRBAN (P4-2). A mondatok és a döntések a
 * `pickup-notice.ts`-ben állnak; itt a kirajzolás van, a szövegek kulcsok.
 *
 * THE CARD BEFORE A CHOICE: while no payment is chosen the sentence names both ways, so it promises "one payment by card". That is true only where the checkout
 * offers card to a mixed cart (`mixed_cart_card`, the answer the Fizetes page reads). Without the shop's yes the cash-on-delivery sentence stands alone.
 */
export default async function SplitNotice({
  lines,
  visible = true,
  fizetes = null,
  countryCode,
  kosar,
}: {
  lines: readonly string[]
  visible?: boolean
  fizetes?: SplitFizetes
  countryCode: string
  /** The cart, to see whether the other half is collected in the shop too: then nothing is shipped, and the sentences say so. */
  kosar?: Pick<HttpTypes.StoreCart, "id" | "shipping_methods"> | null
}) {
  if (!visible) return null
  const t = await vevoiForditas(localeOf(countryCode))
  const mondat =
    fizetes ??
    ((await szallitasiOsztalyValasz("NORMAL"))?.vegyesKosarKartya === true
      ? "nincs"
      : "utanvet")
  const bolti = kosar
    ? await boltiAtvetelAKosaron(kosar).catch(() => false)
    : false
  const fizetesiMondat = !bolti
    ? SPLIT_PAYMENT[mondat]
    : mondat === "kartya"
      ? SPLIT_PAYMENT.kartya
      : mondat === "nincs"
        ? "cartPage.splitPayNonePickup"
        : "cartPage.splitPayAtShop"

  return (
    <section
      className={`flex flex-col gap-2 ${KARTYA} p-5`}
      data-testid="split-notice"
    >
      <span className="text-label text-tk-ink">{t(SPLIT_TITLE)}</span>
      <p className="text-h3 text-tk-ink" data-testid="split-notice-lead">
        {t(SPLIT_LEAD)}
      </p>
      <p className="text-body text-tk-muted">
        {t(bolti ? "cartPage.splitReasonPickup" : SPLIT_REASON)}{" "}
        {t(bolti ? "cartPage.splitPickupBoth" : SPLIT_PICKUP)}
      </p>
      <p className="text-body text-tk-muted" data-testid="split-notice-payment">
        {t(fizetesiMondat)}
      </p>
      {lines.length > 0 && (
        <ul
          className="list-disc pl-5 text-body text-tk-muted"
          data-testid="split-notice-lines"
        >
          {lines.map((cim) => (
            <li key={cim}>{t("cartPage.splitLine", { name: cim })}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-x-7 gap-y-1 text-body text-tk-ink">
        <span>{SHOP_ADDRESS}</span>
        <span>{t(SHOP_HOURS)}</span>
      </div>
    </section>
  )
}
