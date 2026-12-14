import { shippingLinesOfClass } from "@lib/data/product-shipping"
import type { ProductShippingRole } from "@lib/data/product-shipping"
import type { Translate } from "@lib/i18n/dictionary"
import { convertToLocale } from "@lib/util/money"
import { legalacsonyabbHatar } from "@lib/util/szallitas-haladas"

const CIMKE: Record<ProductShippingRole, Parameters<Translate>[0]> = {
  FOXPOST: "ujKezdolap.shipFoxpost",
  GLS_NORMAL: "ujKezdolap.shipGlsNormal",
  GLS_HEAVY: "ujKezdolap.shipGlsHeavy",
  MPL_HOME: "ujKezdolap.shipMplHome",
  MPL_POSTAPONT: "ujKezdolap.shipMplPostapont",
  MPL_LOCKER: "ujKezdolap.shipMplLocker",
}

/**
 * THE FREE-SHIPPING STRIP UNDER THE A v2 HEADER (the A mockup: "Foxpost csomagpontra 30 000 Ft felett ingyenes a szállítás"): one line with the lowest free-shipping threshold of the normal
 * shipping class and its carrier. The number is the shop's own (`/store/shipping-lines`, the settings the checkout prices with), cached with the page; no threshold or no answer: no strip, not an
 * invented sentence. It states the rule for any cart; the cart page's bar shows the cart's own distance.
 */
export default async function SzallitasiCsik({ t }: { t: Translate }) {
  const hatar = legalacsonyabbHatar(await shippingLinesOfClass("NORMAL"))
  if (!hatar) return null
  return (
    <div className="bg-a2-navy text-white/90" data-testid="uj-szallitasi-csik">
      <p className="mx-auto h-8 w-full max-w-[1440px] px-4 text-[12.5px] leading-8 small:px-16">
        {t("header.freeShipStrip", {
          from: convertToLocale({
            amount: hatar.free_from_huf,
            currency_code: "huf",
            maximumFractionDigits: 0,
          }),
          carrier: t(CIMKE[hatar.role]),
        })}
      </p>
    </div>
  )
}
