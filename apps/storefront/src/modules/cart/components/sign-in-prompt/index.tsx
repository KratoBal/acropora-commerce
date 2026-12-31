import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_SECONDARY } from "@modules/common/megjelenes"
import { KARTYA } from "@modules/common/megjelenes"

/** A bejelentkezés felajánlása a vendég kosár fölött. */
const SignInPrompt = async ({
  countryCode,
  pontokkal = false,
}: {
  countryCode: string
  /** the loyalty points can be used in the web shop now */
  pontokkal?: boolean
}) => {
  const t = await vevoiForditas(localeOf(countryCode))

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-4 ${KARTYA} p-5`}
    >
      <div>
        <h2 className="text-h3 text-tk-ink">{t("cartPage.signInHeading")}</h2>
        <p className="text-body text-tk-muted">
          {t("cartPage.signInText")}
          {pontokkal ? ` ${t("loyaltyPoints.signIn")}` : ""}
        </p>
      </div>
      <LocalizedClientLink
        href="/account?vissza=kosar"
        className={BTN_SECONDARY}
        data-testid="sign-in-button"
      >
        {t("cartPage.signInButton")}
      </LocalizedClientLink>
    </div>
  )
}

export default SignInPrompt
