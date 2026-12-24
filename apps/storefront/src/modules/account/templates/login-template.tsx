"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"

import { useTranslate } from "@lib/i18n/use-translate"
import { googleEredmenyE, type GoogleEredmeny } from "@lib/util/google-login"
import type { GoogleElotolt } from "@lib/util/google-login"
import Register from "@modules/account/components/register"
import Login from "@modules/account/components/login"
import { torles as chatTorles } from "@modules/sutyerak/beszelgetes"

export enum LOGIN_VIEW {
  SIGN_IN = "sign-in",
  REGISTER = "register",
}

/** A Google-folyamat vegi kimenete (`?google=`) -> a szotar kulcsa; a sikeres belepes (`ok`) nem hoz uzenetet (a vevo mar bent van). */
const GOOGLE_UZENET: Partial<
  Record<GoogleEredmeny, Parameters<ReturnType<typeof useTranslate>>[0]>
> = {
  "nincs-fiok": "account.auth.google.noAccount",
  level: "account.auth.google.confirmationSent",
  "nincs-level": "account.auth.google.confirmationUnavailable",
  osszekotve: "account.auth.google.linked",
  ervenytelen: "account.auth.google.invalid",
  aszf: "account.auth.google.aszfMissing",
  hiba: "account.auth.google.failed",
}

/**
 * `google`: a backend be van kapcsolva a Google-belepesre (az oldal kerdezi le; a gomb csak akkor latszik). A `?google=` a Google-folyamat vegi kimenete (card 28d69de0, 2. szelet): a "nincs fiok" a regisztracios nezetre visz
 * (a Google-fiokkal ott lehet fiokot kerni), a tobbi a belepo nezeten mondja meg, mi tortent.
 */
const LoginTemplate = ({
  google = false,
  googleElotolt = null,
}: {
  google?: boolean
  /** a Google-cimhez nincs fiok, es a visszahivas utan a Google nevevel es cimevel elotoltve nyilik a regisztracio (acrobot 75498); nincs: a regi ut */
  googleElotolt?: GoogleElotolt | null
}) => {
  const t = useTranslate()
  const keres = useSearchParams()
  const kimenetNyers = keres.get("google")
  const kimenet = googleEredmenyE(kimenetNyers) ? kimenetNyers : null
  // the shop chat's „Regisztrálok" (card 99a83bee)
  const regisztraciotKer = keres.get("nezet") === "regisztracio"
  const [currentView, setCurrentView] = useState(
    kimenet === "nincs-fiok" || kimenet === "aszf" || regisztraciotKer
      ? "register"
      : "sign-in",
  )
  // the visitor may already stand on this page: there the link changes only the address, so the view follows it
  const [elozoKeres, setElozoKeres] = useState(regisztraciotKer)
  if (regisztraciotKer !== elozoKeres) {
    setElozoKeres(regisztraciotKer)
    setCurrentView(regisztraciotKer ? "register" : "sign-in")
  }
  // the account was deleted: its conversation with the shop chat goes too
  const torolve = keres.get("fiok") === "torolve"
  useEffect(() => {
    if (torolve) chatTorles()
  }, [torolve])
  const kulcs = kimenet ? GOOGLE_UZENET[kimenet] : undefined
  // a fiok torlese utan ide erkezik a vevo (`?fiok=torolve`, Balazs 4. levelszovege): az uzenet ugyanabban a sorban all, mint a Google-kimenet
  const googleUzenet = kulcs
    ? t(kulcs)
    : keres.get("fiok") === "torolve"
      ? t("account.delete.deleted")
      : null

  return (
    <>
      {currentView === "sign-in" ? (
        <Login
          setCurrentView={setCurrentView}
          google={google}
          googleUzenet={googleUzenet}
        />
      ) : (
        <Register
          setCurrentView={setCurrentView}
          google={google}
          googleUzenet={googleUzenet}
          googleElotolt={kimenet === "nincs-fiok" ? googleElotolt : null}
        />
      )}
    </>
  )
}

export default LoginTemplate
