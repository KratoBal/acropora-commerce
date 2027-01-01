import type { PontEgyenleg } from "@lib/data/husegpont"
import type { Translate } from "@lib/i18n/dictionary"
import { szamKiiras } from "@lib/util/husegpont"
import { convertToLocale } from "@lib/util/money"

/** The customer's points on the Profile page (Picasso, 2026-12-31; F1 to F4), above the loyalty card: there may be points without a card. */
export function Husegpontok({
  egyenleg,
  t,
}: {
  egyenleg: PontEgyenleg | "hiba"
  t: Translate
}) {
  const penz = (amount: number) =>
    convertToLocale({ amount, currency_code: "huf" })
  const szoveg = () => {
    if (egyenleg === "hiba") return t("loyaltyPoints.accountUnavailable")
    const r = egyenleg.redemption
    if (!r.enabled)
      return egyenleg.balance > 0
        ? t("loyaltyPoints.accountOff", { value: penz(r.point_value) })
        : `${t("loyaltyPoints.accountEmpty")} ${t("loyaltyPoints.accountOffEmpty", { value: penz(r.point_value) })}`
    const szabaly = t("loyaltyPoints.accountRule", {
      value: penz(r.point_value),
      minOrder: penz(r.min_order),
      min: szamKiiras(r.min_points),
    })
    return egyenleg.balance > 0
      ? szabaly
      : `${t("loyaltyPoints.accountEmpty")} ${szabaly}`
  }

  return (
    <section
      className="fiok-kartya mt-3 flex max-w-[842px] flex-col border border-acr-line bg-acr-white p-4 font-acr-sans small:mt-0 small:p-5"
      aria-labelledby="husegpontok-cim"
      data-testid="husegpontok"
    >
      <h2
        id="husegpontok-cim"
        className="text-[20px] font-bold leading-[28px] text-acr-ink small:text-[22px] small:leading-[30px]"
      >
        {t("loyaltyPoints.accountTitle")}
      </h2>
      {egyenleg === "hiba" ? null : (
        <p
          className="mt-2 text-[28px] font-semibold leading-[1.2] tracking-[-0.01em] text-acr-ink"
          data-testid="husegpontok-egyenleg"
        >
          {t("loyaltyPoints.accountPoints", {
            points: szamKiiras(egyenleg.balance),
          })}
        </p>
      )}
      <p
        className={`${egyenleg === "hiba" ? "mt-3" : "mt-1.5"} text-[14px] leading-[20px] text-[color:var(--muted)]`}
        data-testid="husegpontok-szoveg"
      >
        {szoveg()}
      </p>
    </section>
  )
}
