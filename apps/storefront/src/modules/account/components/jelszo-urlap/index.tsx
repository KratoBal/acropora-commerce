"use client"

import { useLocale, useTranslate } from "@lib/i18n/use-translate"
import { authHibaFelirat } from "@lib/util/auth-hiba"
import { useActionState } from "react"

import { changePassword } from "@lib/data/customer"

import { AuthHiba, AuthMezo } from "../auth"

/**
 * A JELSZO MODOSITASA (P5, 257:191; mobilon 257:320): feher, keretes kartya
 * 20 px-es margoval (mobilon kartya nelkul), cim, harom jelszo mezo es egy
 * "Jelszó mentése".
 *
 * A mezok minden bekuldes utan uresek: a React 19 alaphelyzetbe allitja az
 * urlapot, es jelszo soha nem jon vissza a szerverrol (a #418 szabalya). A
 * keret nem mutat sikeruzenetet; a "Mentve." sor mintajara itt all egy, mert
 * kiurult mezok mellett kulonben nem latszana, hogy megtortent.
 */
export default function JelszoUrlap() {
  const t = useTranslate()
  const locale = useLocale()
  const [allapot, mentes] = useActionState(changePassword, null)

  return (
    <form
      action={mentes}
      className="fiok-kartya-asztali flex max-w-[842px] flex-col gap-3 font-acr-sans small:gap-[14px] small:border small:border-acr-line small:bg-acr-white small:p-5"
      data-testid="jelszo-urlap"
    >
      <input type="hidden" name="locale" value={locale} />
      <h2 className="text-[17px] font-semibold leading-[22px] text-acr-ink small:text-[20px] small:leading-[26px]">
        {t("account.password.heading")}
      </h2>
      <AuthMezo
        cimke={t("account.password.current")}
        name="current_password"
        type="password"
        required
        autoComplete="current-password"
        data-testid="current-password-input"
      />
      <AuthMezo
        cimke={t("account.password.next")}
        name="new_password"
        type="password"
        required
        autoComplete="new-password"
        data-testid="new-password-input"
      />
      <AuthMezo
        cimke={t("account.password.nextAgain")}
        name="new_password_again"
        type="password"
        required
        autoComplete="new-password"
        data-testid="new-password-again-input"
      />
      <AuthHiba
        hiba={
          allapot?.state === "error" ? authHibaFelirat(allapot.error, t) : null
        }
        data-testid="jelszo-hiba"
      />
      <div className="flex flex-col gap-2 small:flex-row small:items-center small:gap-4">
        <button
          type="submit"
          className="fiok-gomb flex h-[46px] w-full items-center justify-center bg-acr-heritage text-[13.5px] font-semibold text-acr-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--acr-color-heritage)] small:h-[44px] small:w-[180px]"
          data-testid="jelszo-mentes"
        >
          {t("account.password.save")}
        </button>
        <p
          role="status"
          className="text-[13px] leading-[18px] text-acr-slate"
          data-testid="jelszo-siker"
        >
          {allapot?.state === "success" ? t("account.password.saved") : ""}
        </p>
      </div>
    </form>
  )
}
