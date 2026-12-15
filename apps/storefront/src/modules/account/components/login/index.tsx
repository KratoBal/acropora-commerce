import { login } from "@lib/data/customer"
import { useTranslate } from "@lib/i18n/use-translate"
import { authHibaFelirat } from "@lib/util/auth-hiba"
import { LOGIN_VIEW } from "@modules/account/templates/login-template"
import GoogleGomb from "@modules/account/components/google-belepes"
import { useActionState } from "react"

import { useA2 } from "@modules/common/a2-context"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { LINK } from "@modules/common/megjelenes"

import { AuthGomb, AuthHiba, AuthKartya, AuthMezo, AuthValto } from "../auth"

type Props = {
  setCurrentView: (view: LOGIN_VIEW) => void
  /** a backend be van kapcsolva a Google-belepesre: a gomb latszik (card 28d69de0) */
  google?: boolean
  /** a folyamat vegi uzenet (`?google=`): kesz mondat a vevo nyelven, vagy nincs */
  googleUzenet?: string | null
}

/**
 * BELEPES (P5, 256:3; mobilon 256:103). A keret "Emlékezz rám" es
 * "Elfelejtett jelszó" sora MOST epul (kartya 7bfca4eb): a bolt a levelet az OS
 * sablonjaval kuldi. Az "Emlékezz rám" sora nem: a munkamenet hossza nem allithato
 * (docs/P5-LEFT-OUT.md).
 */
const Login = ({
  setCurrentView,
  google = false,
  googleUzenet = null,
}: Props) => {
  const t = useTranslate()
  const a2 = useA2()
  const [message, formAction] = useActionState(login, null)
  // A failed sign-in keeps the email (React 19 resets the form after the
  // action); the password is typed again.
  const beirt = message?.state === "error" ? message.ertekek : undefined

  return (
    <AuthKartya
      cim={t("account.auth.login.title")}
      leiras={t("account.auth.login.description")}
      mobilLeiras={t("account.auth.login.mobileDescription")}
      data-testid="login-page"
    >
      {/*
        NEM ALLITJUK, HOGY LEVELET KULDTUNK (Balazs, 2026-10-05): a commerce
        hatter vevoi levelet nem kuld. Ez az ag ma el sem erheto, mert a
        `medusa-config.ts`-ben nincs `authVerificationsPerActor`, tehat a Medusa
        nem ker e-mail-ellenorzest. Ha valaki bekapcsolja, amig a level nem
        megy ki, a regisztracio NEM fejezheto be: ez a szoveg ezt mondja meg.
      */}
      {googleUzenet ? (
        <p
          className="border border-acr-line bg-acr-mist p-3 text-[13px] leading-[19px] text-acr-ink"
          role="status"
          data-testid="google-uzenet"
        >
          {googleUzenet}
        </p>
      ) : null}
      {message?.state === "verification_required" && (
        <p
          className="border border-acr-line bg-acr-mist p-3 text-[13px] leading-[19px] text-acr-ink"
          data-testid="login-verification-message"
        >
          {t("account.auth.login.verificationStart")}{" "}
          <strong>{message.email}</strong>.{" "}
          {t("account.auth.login.verificationEnd")}
        </p>
      )}
      <form className="flex flex-col gap-[14px]" action={formAction}>
        <AuthMezo
          cimke={t("account.auth.login.email")}
          name="email"
          type="email"
          title={t("account.auth.login.emailTitle")}
          autoComplete="email"
          required
          defaultValue={beirt?.email ?? ""}
          data-testid="email-input"
        />
        <AuthMezo
          cimke={t("account.auth.login.password")}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          data-testid="password-input"
        />
        {/* AZ ELFELEJTETT JELSZO (kartya 7bfca4eb): a bolt a levelet az OS sablonjaval kuldi, a keret sora most epul */}
        <p
          className={
            a2
              ? "-mt-2 text-right font-text text-small"
              : "-mt-[6px] text-right text-[12.3px] leading-[16px] small:text-[12.5px]"
          }
        >
          <LocalizedClientLink
            href="/elfelejtett-jelszo"
            className={
              a2
                ? `${LINK} inline-flex min-h-[var(--touch)] items-center`
                : "font-semibold text-acr-heritage underline underline-offset-2"
            }
            data-testid="forgot-password-link"
          >
            {t("account.auth.login.forgot")}
          </LocalizedClientLink>
        </p>
        <AuthHiba
          hiba={
            message?.state === "error"
              ? authHibaFelirat(message.error, t)
              : null
          }
          data-testid="login-error-message"
        />
        <AuthGomb data-testid="sign-in-button">
          {t("account.auth.login.submit")}
        </AuthGomb>
      </form>
      {google ? <GoogleGomb mod="belepes" /> : null}
      <AuthValto
        mondat={t("account.auth.login.noAccount")}
        gomb={t("account.auth.login.toRegister")}
        onClick={() => setCurrentView(LOGIN_VIEW.REGISTER)}
        data-testid="register-button"
      />
    </AuthKartya>
  )
}

export default Login
