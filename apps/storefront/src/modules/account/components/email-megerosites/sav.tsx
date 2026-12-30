"use client"

import { useActionState } from "react"

import { emailMegerositesUjra } from "@lib/data/email-megerosites"
import { useTranslate } from "@lib/i18n/use-translate"
import { LINK } from "@modules/common/megjelenes"

const VALASZ = {
  sent: "account.auth.address.sent",
  confirmed: "account.auth.address.already",
  too_many: "account.auth.address.tooMany",
  failed: "account.auth.address.sendFailed",
} as const

/**
 * THE ACCOUNT'S BAND WHILE ITS ADDRESS IS NOT CONFIRMED (task megerositett-cim): what to do, why, and a new mail on asking. The rest of the
 * account works as before.
 */
export default function EmailMegerositesSav() {
  const t = useTranslate()
  const [valasz, ujra, fut] = useActionState(emailMegerositesUjra, null)
  return (
    <div
      className="mb-4 flex flex-col gap-2 border border-acr-line bg-acr-mist p-3 text-[13px] leading-[19px] text-acr-ink small:flex-row small:items-center small:justify-between small:gap-6"
      data-testid="email-megerosites-sav"
    >
      <p>{t("account.auth.address.band")}</p>
      <form action={ujra} className="shrink-0">
        {valasz ? (
          <p role="status" data-testid="email-megerosites-valasz">
            {t(VALASZ[valasz])}
          </p>
        ) : (
          <button
            type="submit"
            disabled={fut}
            aria-busy={fut}
            className={`${LINK} inline-flex min-h-[var(--touch)] items-center disabled:opacity-70`}
            data-testid="email-megerosites-ujra"
          >
            {t("account.auth.address.resend")}
          </button>
        )}
      </form>
    </div>
  )
}
