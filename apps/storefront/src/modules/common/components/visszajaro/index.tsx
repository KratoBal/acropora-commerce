import type { Translate } from "@lib/i18n/dictionary"
import { convertToLocale } from "@lib/util/money"
import { visszajaroSorok, type Visszajaro } from "@lib/util/visszajaro"

/** The refund lines of a called-off order ("Visszaírtuk az ajándékkártyádra: 3 000 Ft"), one per part; nothing without parts. */
export default function VisszajaroLista({
  refunds,
  currencyCode,
  t,
  className = "",
}: {
  refunds: readonly Visszajaro[] | null | undefined
  currencyCode: string
  t: Translate
  className?: string
}) {
  const sorok = visszajaroSorok(refunds, t)
  if (!sorok.length) return null
  return (
    <ul className={"flex flex-col " + className} data-testid="visszajaro">
      {sorok.map((sor) => (
        <li key={sor.cimke}>
          {`${sor.cimke}: ${convertToLocale({ amount: sor.osszeg, currency_code: currencyCode })}`}
        </li>
      ))}
    </ul>
  )
}
