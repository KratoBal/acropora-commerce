import { type Key } from "@lib/i18n/dictionary"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"

/** A három lépés szótár-kulcsai, sorrendben: kosár, adatok, fizetés. */
export const CART_STEPS: readonly Key[] = [
  "cartPage.stepCart",
  "cartPage.stepDetails",
  "cartPage.stepPayment",
]

/**
 * A LÉPÉSJELZŐ. Mobilon egy sor ("1 / 3 · Kosár"), asztalon a három lépés
 * egymás mellett; az aktuális lépés sötét, a többi halvány.
 */
export default async function StepIndicator({
  active = 0,
  countryCode,
}: {
  active?: number
  countryCode: string
}) {
  const t = await vevoiForditas(localeOf(countryCode))

  return (
    <div className="flex flex-col gap-1" data-testid="cart-step-indicator">
      <span className="text-small text-tk-muted small:hidden">
        {t("cartPage.stepOf", {
          current: active + 1,
          total: CART_STEPS.length,
          name: t(CART_STEPS[active]),
        })}
      </span>
      {/* mondatkezdo, szamozott, nem nagybetus (Picasso: "1 Kosár, 2 Átvétel és adatok, 3 Fizetés"); az aktualis lepes sotet es felkover, aria-current */}
      <ol
        aria-label={t("cartPage.stepsLabel")}
        className="hidden items-center gap-3 small:flex"
      >
        {CART_STEPS.map((lepes, i) => (
          <li key={lepes} className="flex items-center gap-3">
            {i > 0 && (
              <span
                aria-hidden="true"
                className="h-px w-8 bg-tk-line"
              />
            )}
            <span
              className={
                i === active
                  ? "text-small font-semibold text-tk-ink"
                  : "text-small text-tk-muted"
              }
              aria-current={i === active ? "step" : undefined}
            >
              {i + 1} {t(lepes)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}
