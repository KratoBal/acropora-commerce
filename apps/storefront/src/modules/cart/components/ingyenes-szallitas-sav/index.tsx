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
 * THE FREE-SHIPPING BAR OF THE CART PAGE (A v2, the A mockup's "Még X Ft az ingyenes szállításig"; acrobot 71761). Every number is the shop's own: the
 * thresholds come from `/store/shipping-lines` (the settings the checkout prices with), the goods total from the cart.
 *
 * PER CARRIER, NOT ONE FOR ALL (Balázs's cart, 2026-12-14 07:46 UTC: at 126 000 Ft the GLS line still read "free above 50 000", and he asked that the Foxpost
 * being free be shown): a carrier whose limit the cart has reached is said to be FREE; the bar runs to the NEXT limit still above the total; a carrier above that is
 * named with its limit. When every limit is reached the bar is full and one sentence names them all. A cart with only a heavy line (no threshold, never free)
 * gets the sentence that its shipping is charged, instead of nothing. Nothing is drawn with no line, no answer or no total. The page draws it only behind the A v2 switch.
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
  if (!haladas) {
    const nehezDijas =
      (sorok?.length ?? 0) > 0 &&
      arukOsszege > 0 &&
      sorok!.every((s) => s.free_from_huf === null) &&
      sorok!.some((s) => s.role === "GLS_HEAVY")
    return nehezDijas ? (
      <div
        className="rounded-[4px] border border-a2-line bg-white p-4 text-[14px] text-a2-ink"
        data-testid="ingyenes-szallitas-dijas"
      >
        {t("cartPage.freeShipHeavy")}
      </div>
    ) : null
  }
  const penz = (amount: number) =>
    convertToLocale({
      amount,
      currency_code: penznem,
      maximumFractionDigits: 0,
    })
  const { elertek, kovetkezo, tovabbiak } = haladas
  const marIngyenes = elertek.length > 0
  const futarok = elertek.map((s) => t(CIMKE[s.role])).join(", ")
  const kovetkezoSzoveg = kovetkezo
    ? t("cartPage.freeShipRemaining", {
        amount: penz(kovetkezo.hianyzik),
        carrier: t(CIMKE[kovetkezo.sor.role]),
      })
    : null
  const szazalek = kovetkezo ? kovetkezo.szazalek : 100
  return (
    <div
      className="rounded-[4px] border border-a2-line bg-white p-4 text-a2-ink"
      data-testid="ingyenes-szallitas-sav"
      data-eleri={marIngyenes ? "igen" : "nem"}
      data-mind={kovetkezo ? "nem" : "igen"}
    >
      <p
        className="text-[15px] font-semibold"
        data-testid="ingyenes-szallitas-szoveg"
      >
        {marIngyenes
          ? t("cartPage.freeShipFreeNow", { carriers: futarok })
          : kovetkezoSzoveg}
      </p>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-a2-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={szazalek}
        data-testid="ingyenes-szallitas-folyamat"
      >
        <div
          className={`h-full rounded-full ${kovetkezo ? "bg-a2-orange" : "bg-a2-green"}`}
          style={{ width: `${szazalek}%` }}
        />
      </div>
      {marIngyenes && kovetkezoSzoveg ? (
        <p
          className="mt-2 text-[13px] text-a2-slate"
          data-testid="ingyenes-szallitas-kovetkezo"
        >
          {kovetkezoSzoveg}
        </p>
      ) : null}
      {tovabbiak.length > 0 ? (
        <ul className="mt-1 grid gap-[2px] text-[13px] text-a2-slate">
          {tovabbiak.map((sor) => (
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
