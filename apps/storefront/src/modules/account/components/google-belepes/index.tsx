"use client"

import { googleKezdes } from "@lib/data/google-login"
import { useTranslate } from "@lib/i18n/use-translate"
import { ADATKEZELES_CIM, ASZF_CIM } from "@lib/util/aszf"
import type { GoogleMod } from "@lib/util/google-login"
import { useA2 } from "@modules/common/a2-context"
import { BTN_SECONDARY } from "@modules/common/megjelenes"
import { useParams } from "next/navigation"
import { useFormStatus } from "react-dom"

function Gomb({ szoveg }: { szoveg: string }) {
  const { pending } = useFormStatus()
  const a2 = useA2()
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={
        a2
          ? `${BTN_SECONDARY} w-full disabled:opacity-70`
          : "flex h-[48px] w-full items-center justify-center border border-acr-line bg-acr-white text-[13.8px] font-semibold text-acr-ink disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      }
      data-testid="google-gomb"
    >
      {szoveg}
    </button>
  )
}

/**
 * A GOOGLE-GOMB A BELEPO ES A REGISZTRACIOS OLDALON (card 28d69de0, 2. szelet): a gomb csak akkor kerul az oldalra, ha a backend be van kapcsolva a Google-belepesre (`googleBeKapcsolva`); a nyelv a lap szegmense (`hu` / `en-hu`:
 * a Google kliensben csak ezekre van visszahivasi cim). A REGISZTRACIOS gombon alatta all az ASZF-mondat: a gombra kattintassal a vevo elfogadja (a backend ezert hozhat letre fiokot: `create`), az elfogadas a fiok letrejottekor rogzul.
 * A belepo oldal gombja fiok nelkuli cimnel NEM hoz letre fiokot.
 */
export default function GoogleGomb({ mod }: { mod: GoogleMod }) {
  const t = useTranslate()
  const a2 = useA2()
  const { countryCode } = useParams() as { countryCode: string }
  return (
    <form
      action={googleKezdes}
      className="flex flex-col gap-2"
      data-testid="google-urlap"
    >
      <input type="hidden" name="kozeg" value={countryCode} />
      <input type="hidden" name="mod" value={mod} />
      <p
        className={
          a2
            ? "text-center font-text text-small text-tk-muted"
            : "text-center text-[12px] text-acr-slate"
        }
        aria-hidden="true"
      >
        {t("account.auth.google.vagy")}
      </p>
      <Gomb
        szoveg={
          mod === "belepes"
            ? t("account.auth.google.loginButton")
            : t("account.auth.google.registerButton")
        }
      />
      {mod === "regisztracio" ? (
        <p
          className={
            a2
              ? "font-text text-small text-tk-muted"
              : "text-[12.3px] leading-[16px] text-acr-slate"
          }
          data-testid="google-aszf"
        >
          {t("account.auth.google.consentStart")}{" "}
          <a
            href={ASZF_CIM}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {t("account.auth.register.termsLink")}
          </a>{" "}
          {t("account.auth.register.acceptMiddle")}{" "}
          <a
            href={ADATKEZELES_CIM}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {t("account.auth.register.privacyLink")}
          </a>
          .
        </p>
      ) : null}
    </form>
  )
}
