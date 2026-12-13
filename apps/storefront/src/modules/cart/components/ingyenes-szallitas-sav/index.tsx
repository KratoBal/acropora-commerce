import type {
  ProductShippingLine,
  ProductShippingRole,
} from "@lib/data/product-shipping"
import type { Translate } from "@lib/i18n/dictionary"
import { szallitasHaladas } from "@lib/util/szallitas-haladas"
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
 * THE FREE-SHIPPING BAR OF THE CART PAGE (A v2, the A mockup's "Még X Ft az ingyenes szállításig"; acrobot 71761): a sentence and a progress bar,
 * for the carrier with the lowest threshold, and a small line for each other carrier with its limit. Every number is the shop's own: the thresholds come
 * from `/store/shipping-lines` (the settings the checkout prices with), the goods total from the cart. Nothing is drawn when there is no threshold to
 * show (a pickup-only or heavy cart, an unanswered request). The page decides to draw it only behind the A v2 switch.
 */
export default function IngyenesSzallitasSav({
  sorok,
  arukOsszege,
  penznem,
  t,
}: {
  sorok: readonly ProductShippingLine[] | null
  /** the cart's item total with tax, before discounts, in the cart currency (forints) */
  arukOsszege: number
  penznem: string
  t: Translate
}) {
  const haladas = szallitasHaladas(sorok, arukOsszege)
  if (!haladas) return null
  const penz = (amount: number) =>
    convertToLocale({
      amount,
      currency_code: penznem,
      maximumFractionDigits: 0,
    })
  const futar = t(CIMKE[haladas.sor.role])
  return (
    <div
      className="rounded-[4px] border border-a2-line bg-white p-4 text-a2-ink"
      data-testid="ingyenes-szallitas-sav"
      data-eleri={haladas.eleri ? "igen" : "nem"}
    >
      <p
        className="text-[15px] font-semibold"
        data-testid="ingyenes-szallitas-szoveg"
      >
        {haladas.eleri
          ? t("cartPage.freeShipReached", { carrier: futar })
          : t("cartPage.freeShipRemaining", {
              amount: penz(haladas.hianyzik),
              carrier: futar,
            })}
      </p>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-a2-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={haladas.szazalek}
        data-testid="ingyenes-szallitas-folyamat"
      >
        <div
          className={`h-full rounded-full ${haladas.eleri ? "bg-a2-green" : "bg-a2-orange"}`}
          style={{ width: `${haladas.szazalek}%` }}
        />
      </div>
      {haladas.masok.length > 0 ? (
        <ul className="mt-2 grid gap-[2px] text-[13px] text-a2-slate">
          {haladas.masok.map((sor) => (
            <li key={sor.role} data-testid={`ingyenes-szallitas-${sor.role}`}>
              {t("cartPage.freeShipOther", {
                carrier: t(CIMKE[sor.role]),
                from: penz(sor.free_from_huf),
              })}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
