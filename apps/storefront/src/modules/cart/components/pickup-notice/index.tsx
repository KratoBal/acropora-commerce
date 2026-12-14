import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"

import {
  HOLD_PROMISE,
  PICKUP_LEAD,
  PICKUP_REASON,
  PICKUP_TITLE,
  SHOP_ADDRESS,
  SHOP_HOURS,
} from "./pickup-notice"
import { KARTYA } from "@modules/common/megjelenes"

/**
 * A BOLTI ÁTVÉTEL SÁVJA A KOSÁRBAN. A tartalmi döntések a `pickup-notice.ts`
 * fejlécében állnak; itt csak a kirajzolás van: a kezdőlap és a kategórialap
 * világos stílusában (`acr-` tokenek), a szövegek szótár-kulcsok.
 */
export default async function PickupNotice({
  lines,
  visible = true,
  countryCode,
}: {
  lines: readonly string[]
  visible?: boolean
  countryCode: string
}) {
  if (!visible) return null
  const t = await vevoiForditas(localeOf(countryCode))

  return (
    <section
      className={`flex flex-col gap-2 ${KARTYA} p-5`}
      data-testid="pickup-notice"
    >
      <span
        className="text-label text-tk-ink"
        data-testid="pickup-notice-cimke"
      >
        {t(PICKUP_TITLE)}
      </span>
      <p className="text-h3 text-tk-ink">{t(PICKUP_LEAD)}</p>
      <p className="text-body text-tk-muted" data-testid="pickup-notice-indok">
        {t(PICKUP_REASON)}
      </p>
      {lines.length > 0 && (
        <ul
          className="list-disc pl-5 text-body text-tk-muted"
          data-testid="pickup-notice-lines"
        >
          {lines.map((cim) => (
            <li key={cim}>{t("cartPage.pickupLine", { name: cim })}</li>
          ))}
        </ul>
      )}
      <div
        className="flex flex-wrap gap-x-7 gap-y-1 text-body text-tk-ink"
        data-testid="pickup-notice-sor"
      >
        <span>{SHOP_ADDRESS}</span>
        <span>{t(SHOP_HOURS)}</span>
        <span>{t(HOLD_PROMISE)}</span>
      </div>
    </section>
  )
}
