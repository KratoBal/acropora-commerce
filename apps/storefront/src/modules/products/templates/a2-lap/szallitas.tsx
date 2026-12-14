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
 * THE PICKUP AND SHIPPING BLOCK OF THE A v2 PRODUCT PAGE (cards eedb3e4e, then Balázs 2026-12-13 20:29 UTC "ezt rendezzük"): ONE heading and rows of ONE shape, all with the same left edge: the name on the left, the price
 * on the right, a smaller grey second line under it, a thin rule between the rows. The first row is the shop pickup (when the product can be bought: the page's own `anyVariantPurchasable`), then one row per carrier.
 * Every number comes from `productShipping` (the checkout's own settings) and the hours from the company data; nothing is written in here. A product with neither a pickup row nor a delivery line shows nothing, not an empty heading.
 */
export default async function A2Szallitas({
  productId,
  countryCode,
  boltiAtvetel = false,
}: {
  productId: string
  countryCode: string
  /** The product can be bought, so the shop pickup is offered (the same condition the checkout uses). */
  boltiAtvetel?: boolean
}) {
  const sorok = (await productShipping(productId)) ?? []
  if (!sorok.length && !boltiAtvetel) return null
  const t = await vevoiForditas(localeOf(countryCode))
  const ar = (amount: number) =>
    convertToLocale({ amount, currency_code: "huf", maximumFractionDigits: 0 })
  return (
    <div data-testid="a2-szallitas">
      <h2 className="mb-1 text-h3 text-tk-ink">{t("ujKezdolap.shipTitle")}</h2>
      <ul className="divide-y divide-tk-line text-body">
        {boltiAtvetel ? (
          <Sor
            testId="a2-szallitas-ATVETEL"
            nev={t("product.pickupLabel")}
            ar={t("ujKezdolap.shipPickupFree")}
            alsor={t("ujKezdolap.shipPickupHours")}
          />
        ) : null}
        {sorok.map((sor) => (
          <Sor
            key={sor.role}
            testId={`a2-szallitas-${sor.role}`}
            nev={t(CIMKE[sor.role])}
            ar={ar(sor.amount_huf)}
            alsor={
              sor.free_from_huf === null
                ? null
                : t("ujKezdolap.shipFreeFrom", { from: ar(sor.free_from_huf) })
            }
          />
        ))}
      </ul>
    </div>
  )
}

function Sor({
  testId,
  nev,
  ar,
  alsor,
}: {
  testId: string
  nev: string
  ar: string
  alsor: string | null
}) {
  return (
    <li className="py-2" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-4 text-tk-ink">
        <span className="font-semibold">{nev}</span>
        <span className="whitespace-nowrap font-num font-semibold">{ar}</span>
      </div>
      {alsor ? (
        <p className="mt-0.5 text-small text-tk-muted">{alsor}</p>
      ) : null}
    </li>
  )
}
