"use client"

import {
  googleElotoltElvetes,
  googleRegisztracioKuld,
} from "@lib/data/google-login"
import { useTranslate } from "@lib/i18n/use-translate"
import { authHibaFelirat } from "@lib/util/auth-hiba"
import { visszaKulcsE } from "@lib/util/belepes-vissza"
import type { GoogleElotolt } from "@lib/util/google-login"
import { useA2 } from "@modules/common/a2-context"
import { useParams, useSearchParams } from "next/navigation"
import { useActionState } from "react"

import { AuthGomb, AuthHiba, AuthMezo } from "../auth"
import AszfPipa from "../auth/aszf-pipa"

/**
 * A GOOGLE-REGISZTRACIO ELOTOLTVE (Balazs 2026-12-16 17:42, acrobot 75498): a Google-cimhez nincs fiok, a vevo nem megy ujra a Google-hoz. A nev a Google-fiokbol van elotoltve (atirhato), a CIM a
 * Google-fiok cime es nem szerkesztheto (a fiok arra a megerositett cimre jon letre, amit a Google adott), az ASZF-pipa KOTELEZO (a szerver is megkoveteli). Jelszo nincs: a belepes Google-lal megy.
 * Hibas kuldes utan a beirt nevek megmaradnak (a React 19 az urlapot alaphelyzetbe allitja a muvelet utan).
 */
export default function GoogleElotoltUrlap({
  elotolt,
}: {
  elotolt: GoogleElotolt
}) {
  const t = useTranslate()
  const a2 = useA2()
  const { countryCode } = useParams() as { countryCode: string }
  // ahonnan a vevo jott (kartya 125456f5): mindket urlap tovabbviszi
  const vissza = useSearchParams().get("vissza")
  const visszaMezo = visszaKulcsE(vissza) ? (
    <input type="hidden" name="vissza" value={vissza} />
  ) : null
  const [allapot, formAction] = useActionState(googleRegisztracioKuld, null)
  const nevek = allapot?.ertekek ?? elotolt
  return (
    <>
      <form
        className="flex flex-col gap-[14px]"
        action={formAction}
        data-testid="google-elotolt-urlap"
      >
        <input type="hidden" name="kozeg" value={countryCode} />
        {visszaMezo}
        <AuthMezo
          cimke={t("account.auth.register.lastName")}
          name="last_name"
          required
          defaultValue={nevek.last_name}
          autoComplete="family-name"
          data-testid="google-last-name-input"
        />
        <AuthMezo
          cimke={t("account.auth.register.firstName")}
          name="first_name"
          required
          defaultValue={nevek.first_name}
          autoComplete="given-name"
          data-testid="google-first-name-input"
        />
        <AuthMezo
          cimke={t("account.auth.google.prefillEmail")}
          name="google_email"
          type="email"
          readOnly
          value={elotolt.email}
          data-testid="google-email-input"
        />
        <AszfPipa
          defaultChecked={false}
          data-testid="google-elotolt-aszf-checkbox"
        />
        <AuthHiba
          hiba={
            allapot
              ? authHibaFelirat(
                  allapot.hiba === "aszf" ? "aszf_required" : "names_required",
                  t,
                )
              : null
          }
          data-testid="google-elotolt-hiba"
        />
        <AuthGomb data-testid="google-elotolt-gomb">
          {t("account.auth.google.prefillSubmit")}
        </AuthGomb>
      </form>
      <form action={googleElotoltElvetes}>
        <input type="hidden" name="kozeg" value={countryCode} />
        {visszaMezo}
        <button
          type="submit"
          className={
            a2
              ? "font-text text-body text-tk-muted underline underline-offset-2"
              : "text-[12.3px] leading-[16px] text-acr-slate underline underline-offset-2 small:text-[12.5px]"
          }
          data-testid="google-elotolt-elvet"
        >
          {t("account.auth.google.prefillCancel")}
        </button>
      </form>
    </>
  )
}
