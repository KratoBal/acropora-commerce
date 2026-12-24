import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

/**
 * AN ORDER THIS VISITOR IS NOT SHOWN: one neutral page for an order that does not exist, for someone else's, and for one whose view
 * cookie ran out, so it gives nothing away (audit P1/5, A6b). No thank-you and no order number: a made-up address must not say an
 * order was placed, and a plain "not found" would tell a real buyer that theirs does not exist (test shop walk, 2026-12-24).
 */
export default async function OrderNotShown({
  countryCode,
  signedIn,
}: {
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
  signedIn: boolean
}) {
  const t = await vevoiForditas(localeOf(countryCode))
  return (
    <div className="min-h-[calc(100vh-64px)] bg-acr-mist py-10 small:py-14">
      <div
        className="content-container flex max-w-[640px] flex-col items-center gap-4 text-center font-text"
        data-testid="order-not-shown"
      >
        <h1 className="text-[26px] font-normal leading-[32px] text-acr-ink small:text-[34px] small:leading-[42px]">
          {t("orderConfirmed.hiddenTitle")}
        </h1>
        <p className="text-[15px] leading-[22px] text-acr-slate">
          {t("orderConfirmed.hiddenText")}
        </p>
        <LocalizedClientLink
          href={signedIn ? "/account/orders" : "/account"}
          className="mt-2 flex h-12 items-center justify-center bg-acr-heritage px-6 text-[15px] font-semibold text-acr-white hover:opacity-90"
          data-testid="order-not-shown-account"
        >
          {signedIn
            ? t("orderConfirmed.hiddenOrders")
            : t("orderConfirmed.hiddenSignIn")}
        </LocalizedClientLink>
        {/* for a guest whose view cookie ran out: signing in does not help them, the order number and the address do */}
        <LocalizedClientLink
          href="/rendeles-megtekintese"
          className="flex h-11 items-center justify-center border border-acr-line px-6 text-[14px] font-medium text-acr-ink hover:border-acr-slate"
          data-testid="order-not-shown-view"
        >
          {t("orderConfirmed.hiddenView")}
        </LocalizedClientLink>
        <LocalizedClientLink
          href="/elerhetosegek"
          className="flex h-11 items-center justify-center border border-acr-line px-6 text-[14px] font-medium text-acr-ink hover:border-acr-slate"
          data-testid="order-not-shown-contact"
        >
          {t("orderConfirmed.hiddenContact")}
        </LocalizedClientLink>
      </div>
    </div>
  )
}
