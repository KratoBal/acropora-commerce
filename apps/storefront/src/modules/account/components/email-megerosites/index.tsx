"use client"

import { useActionState, useEffect, useState } from "react"
import { useFormStatus } from "react-dom"

import {
  emailMegerosites,
  emailMegerositesBelepes,
} from "@lib/data/email-megerosites"
import { useTranslate } from "@lib/i18n/use-translate"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_PRIMARY, KARTYA, LINK } from "@modules/common/megjelenes"

function Gomb({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={`${BTN_PRIMARY} w-full disabled:opacity-70`}
      data-testid="email-megerosites-gomb"
    >
      {children}
    </button>
  )
}

/**
 * THE MAILED LINK'S PAGE: one button, which confirms the address, or signs the reader in first. The token leaves the address bar as soon as it
 * is read (like the password reset's), and stays in the component: the page's own refresh after the action no longer brings it.
 */
export default function EmailMegerosites({
  kozeg,
  token: kapott,
  belepve,
}: {
  kozeg: string
  token: string | null
  belepve: boolean
}) {
  const t = useTranslate()
  const [token] = useState(kapott)
  const [allapot, megerosit] = useActionState(emailMegerosites, null)
  useEffect(() => {
    const cim = new URL(window.location.href)
    if (!cim.searchParams.has("token")) return
    cim.searchParams.delete("token")
    window.history.replaceState(
      window.history.state,
      "",
      cim.pathname + cim.search + cim.hash,
    )
  }, [])

  const hiba = allapot?.state === "error" ? allapot.error : null
  const kesz = allapot?.state === "success"
  const rossz = !token || hiba === "invalid"
  // a session that ended between opening the page and pressing the button
  const belepesKell = !belepve || hiba === "sign_in"

  return (
    <div className="bg-tk-bg px-4 pb-10 pt-6 font-text text-body text-tk-ink small:py-16">
      <div className="mx-auto flex w-full justify-center">
        <div
          className={`${KARTYA} flex w-full flex-col gap-4 p-6 small:max-w-[520px] small:p-10`}
          data-testid="email-megerosites"
        >
          <h1 className="text-h1 text-tk-ink">
            {t("account.auth.address.title")}
          </h1>
          <p
            role={kesz ? "status" : rossz || hiba ? "alert" : undefined}
            data-testid="email-megerosites-szoveg"
          >
            {kesz
              ? t("account.auth.address.done")
              : rossz
                ? t("account.auth.address.invalid")
                : belepesKell
                  ? t("account.auth.address.signIn")
                  : hiba
                    ? t("account.auth.address.failed")
                    : t("account.auth.address.question")}
          </p>
          {kesz || rossz ? null : belepesKell ? (
            <form action={emailMegerositesBelepes}>
              <input type="hidden" name="kozeg" value={kozeg} />
              <input type="hidden" name="token" value={token} />
              <Gomb>{t("account.auth.address.signInButton")}</Gomb>
            </form>
          ) : (
            <form action={megerosit}>
              <input type="hidden" name="token" value={token} />
              <Gomb>{t("account.auth.address.button")}</Gomb>
            </form>
          )}
          <LocalizedClientLink
            href="/account"
            className={`${LINK} self-start`}
            data-testid="email-megerosites-fiok"
          >
            {t("account.auth.address.toAccount")}
          </LocalizedClientLink>
        </div>
      </div>
    </div>
  )
}
