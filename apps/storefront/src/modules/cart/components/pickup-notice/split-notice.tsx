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
 */
export default async function SplitNotice({
  lines,
  visible = true,
  fizetes = null,
  countryCode,
}: {
  lines: readonly string[]
  visible?: boolean
  fizetes?: SplitFizetes
  countryCode: string
}) {
  if (!visible) return null
  const t = await vevoiForditas(localeOf(countryCode))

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
        {t(SPLIT_REASON)} {t(SPLIT_PICKUP)}
      </p>
      <p className="text-body text-tk-muted" data-testid="split-notice-payment">
        {t(SPLIT_PAYMENT[fizetes ?? "nincs"])}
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
