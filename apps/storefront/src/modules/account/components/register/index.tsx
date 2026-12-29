"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import { useParams } from "next/navigation"
import { authHibaFelirat } from "@lib/util/auth-hiba"
import { useActionState } from "react"

import { signup } from "@lib/data/customer"
import { LOGIN_VIEW } from "@modules/account/templates/login-template"
import GoogleGomb from "@modules/account/components/google-belepes"
import GoogleElotoltUrlap from "@modules/account/components/google-elotoltott"
import type { GoogleElotolt } from "@lib/util/google-login"
import { useA2 } from "@modules/common/a2-context"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { LINK } from "@modules/common/megjelenes"

import { AuthGomb, AuthHiba, AuthKartya, AuthMezo, AuthValto } from "../auth"
import AszfPipa from "../auth/aszf-pipa"

type Props = {
  setCurrentView: (view: LOGIN_VIEW) => void
  /** a backend be van kapcsolva a Google-belepesre: a gomb latszik (card 28d69de0) */
  google?: boolean
  /** a folyamat vegi uzenet (`?google=`): kesz mondat a vevo nyelven, vagy nincs */
  googleUzenet?: string | null
  /** a Google-cimhez nincs fiok: a Google nevevel es cimevel elotoltott regisztracio (acrobot 75498); nincs: a regi urlap */
  googleElotolt?: GoogleElotolt | null
}

/**
 * REGISZTRACIO (P5, 256:36; mobilon 256:124).
 *
 * A keret egyetlen "Név" mezot mutat; itt KET mezo all (vezeteknev,
 * keresztnev), mert a Medusa vevo ket mezon tarolja, es a szamla is kulon
 * kezeli. Szetvagni egy mezot szokoznel talalgatas lenne. A telefonszam a
 * profilba kerul, ahogy a keret is mutatja (257:3).
 *
 * AZ ASZF-PIPA KOTELEZO, es az elfogadas IDOBELYEGGEL ES VERZIOVAL rogzul a
 * vevon (`lib/util/aszf.ts`). A szerver is ellenorzi, nem csak a bongeszo.
 */
const Register = ({
  setCurrentView,
  google = false,
  googleUzenet = null,
  googleElotolt = null,
}: Props) => {
  const t = useTranslate()
  const a2 = useA2()
  // the page's own segment (`en-hu`), for the language of the account's mails
  const { countryCode } = useParams() as { countryCode?: string }
  const [message, formAction] = useActionState(signup, null)
  // After a failed submit the fields refill from the submitted values: React 19
  // resets the form after the action. The passwords are typed again.
  const beirt = message?.state === "error" ? message.ertekek : undefined
  // An address taken over from the old shop: the way on is a new password.
  const regiFiok =
    message?.state === "error" &&
    (message.error === "imported_account" ||
      message.error === "imported_account_reset")

  return (
    <AuthKartya
      cim={t("account.auth.register.title")}
      leiras={t("account.auth.register.description")}
      mobilLeiras={t("account.auth.register.mobileDescription")}
      data-testid="register-page"
    >
      {googleElotolt ? (
        <p
          className="border border-acr-line bg-acr-mist p-3 text-[13px] leading-[19px] text-acr-ink"
          role="status"
          data-testid="google-uzenet"
        >
          {t("account.auth.google.prefillIntro")}
        </p>
      ) : googleUzenet ? (
        <p
          className="border border-acr-line bg-acr-mist p-3 text-[13px] leading-[19px] text-acr-ink"
          role="status"
          data-testid="google-uzenet"
        >
          {googleUzenet}
        </p>
      ) : null}
      {/*
        NEM ALLITJUK, HOGY LEVELET KULDTUNK (Balazs, 2026-10-05): a commerce
        hatter vevoi levelet nem kuld. Ez az ag ma el sem erheto, mert a
        `medusa-config.ts`-ben nincs `authVerificationsPerActor`, tehat a Medusa
        nem ker e-mail-ellenorzest. Ha valaki bekapcsolja, amig a level nem
        megy ki, a regisztracio NEM fejezheto be: ez a szoveg ezt mondja meg.
      */}
      {message?.state === "verification_required" && (
        <p
          className="border border-acr-line bg-acr-mist p-3 text-[13px] leading-[19px] text-acr-ink"
          data-testid="register-verification-message"
        >
          {t("account.auth.login.verificationStart")}{" "}
          <strong>{message.email}</strong>.{" "}
          {t("account.auth.login.verificationEnd")}
        </p>
      )}
      {googleElotolt ? (
        <GoogleElotoltUrlap elotolt={googleElotolt} />
      ) : (
        <>
          <form className="flex flex-col gap-[14px]" action={formAction}>
            <input
              type="hidden"
              name="page_segment"
              value={countryCode ?? ""}
            />
            <AuthMezo
              cimke={t("account.auth.register.lastName")}
              name="last_name"
              required
              defaultValue={beirt?.last_name ?? ""}
              autoComplete="family-name"
              data-testid="last-name-input"
            />
            <AuthMezo
              cimke={t("account.auth.register.firstName")}
              name="first_name"
              required
              defaultValue={beirt?.first_name ?? ""}
              autoComplete="given-name"
              data-testid="first-name-input"
            />
            <AuthMezo
              cimke={t("account.auth.register.email")}
              name="email"
              type="email"
              required
              autoComplete="email"
              defaultValue={beirt?.email ?? ""}
              data-testid="email-input"
            />
            <AuthMezo
              cimke={t("account.auth.register.password")}
              name="password"
              type="password"
              required
              autoComplete="new-password"
              data-testid="password-input"
            />
            <AuthMezo
              cimke={t("account.auth.register.passwordAgain")}
              name="password_again"
              type="password"
              required
              autoComplete="new-password"
              data-testid="password-again-input"
            />
            <AszfPipa
              defaultChecked={beirt?.aszf === "on"}
              data-testid="aszf-checkbox"
            />
            <AuthHiba
              hiba={
                message?.state === "error"
                  ? authHibaFelirat(message.error, t)
                  : null
              }
              data-testid="register-error"
            />
            {regiFiok && (
              <p className={a2 ? "font-text text-body" : "text-[12.5px]"}>
                <LocalizedClientLink
                  href="/elfelejtett-jelszo"
                  className={
                    a2
                      ? `${LINK} inline-flex min-h-[var(--touch)] items-center`
                      : "font-semibold text-acr-heritage underline underline-offset-2"
                  }
                  data-testid="register-forgot-password-link"
                >
                  {t("account.auth.login.forgot")}
                </LocalizedClientLink>
              </p>
            )}
            <AuthGomb data-testid="register-button">
              {t("account.auth.register.submit")}
            </AuthGomb>
          </form>
          {google ? <GoogleGomb mod="regisztracio" /> : null}
        </>
      )}
      <AuthValto
        mondat={t("account.auth.register.haveAccount")}
        gomb={t("account.auth.register.toLogin")}
        onClick={() => setCurrentView(LOGIN_VIEW.SIGN_IN)}
        data-testid="sign-in-link"
      />
    </AuthKartya>
  )
}

export default Register
