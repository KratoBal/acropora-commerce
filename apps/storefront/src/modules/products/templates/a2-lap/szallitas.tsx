import {
  productShipping,
  type ProductShippingRole,
} from "@lib/data/product-shipping"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import type { Translate } from "@lib/i18n/dictionary"
import { convertToLocale } from "@lib/util/money"

const CIMKE: Record<ProductShippingRole, Parameters<Translate>[0]> = {
  FOXPOST: "ujKezdolap.shipFoxpost",
  GLS_NORMAL: "ujKezdolap.shipGlsNormal",
  GLS_HEAVY: "ujKezdolap.shipGlsHeavy",
  MPL_HOME: "ujKezdolap.shipMplHome",
  MPL_POSTAPONT: "ujKezdolap.shipMplPostapont",
  MPL_LOCKER: "ujKezdolap.shipMplLocker",
}

/**
 * THE SHIPPING LINES OF THE A v2 PRODUCT PAGE (card eedb3e4e): per carrier its fee and, where there is one, the order value
 * from which it is free. Every number comes from `productShipping` (the checkout's own settings); a product with no
 * delivery line (pickup only, or the answer missing) shows nothing at all, not an empty heading.
 */
export default async function A2Szallitas({
  productId,
  countryCode,
}: {
  productId: string
  countryCode: string
}) {
  const sorok = await productShipping(productId)
  if (!sorok?.length) return null
  const t = await vevoiForditas(localeOf(countryCode))
  const ar = (amount: number) =>
    convertToLocale({ amount, currency_code: "huf", maximumFractionDigits: 0 })
  return (
    <div data-testid="a2-szallitas">
      <h2 className="mb-1 text-[15px] font-semibold">
        {t("ujKezdolap.shipTitle")}
      </h2>
      <ul className="grid gap-[3px] text-[13px] text-[#5b6b7a]">
        {sorok.map((sor) => (
          <li key={sor.role} data-testid={`a2-szallitas-${sor.role}`}>
            {sor.free_from_huf === null
              ? t("ujKezdolap.shipFee", {
                  label: t(CIMKE[sor.role]),
                  fee: ar(sor.amount_huf),
                })
              : t("ujKezdolap.shipFeeFree", {
                  label: t(CIMKE[sor.role]),
                  fee: ar(sor.amount_huf),
                  from: ar(sor.free_from_huf),
                })}
          </li>
        ))}
      </ul>
    </div>
  )
}
