import { HttpTypes } from "@medusajs/types"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"

import { localeOf } from "@lib/i18n/locale"
import { rendelesiAdatok } from "@lib/util/fizetesi-oldal"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import PenztarKartya from "@modules/checkout/components/penztar-kartya"

/** "Rendelési adatok" (Figma 209:3): a mar rogzitett kapcsolattartas es szamlazas. */
export default async function RendelesiAdatok({
  cart,
  countryCode,
}: {
  cart: HttpTypes.StoreCart
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
}) {
  const t = await vevoiForditas(localeOf(countryCode))
  const adat = rendelesiAdatok(cart, localeOf(countryCode))
  const a2 = a2Aktiv(process.env)
  return (
    <PenztarKartya
      cim={t("checkoutPayment.cardOrderData")}
      data-testid="rendelesi-adatok"
    >
      <div className="grid grid-cols-1 gap-4 small:grid-cols-2">
        <div>
          <p
            className={
              a2
                ? "mb-1 font-text text-label text-tk-muted"
                : "mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-acr-heritage"
            }
          >
            {t("checkoutPayment.cardContact")}
          </p>
          <p className="text-[15px] font-medium text-acr-ink">
            {adat.kapcsolat.nev}
          </p>
          <p className="text-[13px] text-acr-slate">
            {adat.kapcsolat.elerhetoseg}
          </p>
        </div>
        <div>
          <p
            className={
              a2
                ? "mb-1 font-text text-label text-tk-muted"
                : "mb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-acr-heritage"
            }
          >
            {t("checkoutPayment.cardBilling")}
          </p>
          <p className="text-[15px] font-medium text-acr-ink">
            {adat.szamlazas.nev}
          </p>
          <p className="text-[13px] text-acr-slate">{adat.szamlazas.cim}</p>
        </div>
      </div>
    </PenztarKartya>
  )
}
