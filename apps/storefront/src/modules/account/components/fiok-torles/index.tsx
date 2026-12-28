"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import { useParams } from "next/navigation"
import { useActionState, useState } from "react"

import { deleteAccount } from "@lib/data/customer"

import { AuthHiba, AuthMezo } from "../auth"

/**
 * A FIOK TORLESE (Balazs 4. levelszovege, 2026-12-17; acrobot 76148-76152). A Beallitasok lapon, a jelszo alatt: egy gomb nyitja, es
 * nyitva kimondja, mi marad (a rendelesek es a szamlak, 8 evig) es mi vesz el (a husegpont, a hirlevel, a belepes, a cimek). A
 * vegleges gomb a beirt szoval es (ha a fiok jelszoval lep be) a jelenlegi jelszoval torol; a backend ugyanezt ellenorzi.
 */
export default function FiokTorles() {
  const t = useTranslate()
  const params = useParams<{ countryCode?: string }>()
  const [nyitva, setNyitva] = useState(false)
  const [allapot, torles] = useActionState(deleteAccount, null)

  return (
    <section
      className="fiok-kartya-asztali flex max-w-[842px] flex-col gap-3 font-acr-sans small:gap-[14px] small:border small:border-acr-line small:bg-acr-white small:p-5"
      data-testid="fiok-torles"
    >
      <h2 className="text-[17px] font-semibold leading-[22px] text-acr-ink small:text-[20px] small:leading-[26px]">
        {t("account.delete.heading")}
      </h2>
      {nyitva ? (
        <form
          action={torles}
          className="flex flex-col gap-3"
          data-testid="fiok-torles-urlap"
        >
          <input
            type="hidden"
            name="page_segment"
            value={params?.countryCode ?? "hu"}
          />
          <div
            className="text-[13.5px] leading-[20px] text-acr-ink"
            data-testid="fiok-torles-kovetkezmenyek"
          >
            <p>{t("account.delete.intro")}</p>
            <ul className="list-disc pl-5">
              <li>{t("account.delete.keeps")}</li>
              <li>{t("account.delete.points")}</li>
              <li>{t("account.delete.newsletter")}</li>
              <li>{t("account.delete.signin")}</li>
            </ul>
            <p className="font-semibold">{t("account.delete.final")}</p>
          </div>
          <AuthMezo
            cimke={t("account.delete.passwordLabel")}
            name="password"
            type="password"
            autoComplete="current-password"
            data-testid="fiok-torles-jelszo"
          />
          <p className="text-[12.5px] leading-[17px] text-acr-slate">
            {t("account.delete.passwordHint")}
          </p>
          <AuthMezo
            cimke={t("account.delete.wordLabel")}
            name="confirmation"
            type="text"
            required
            autoComplete="off"
            data-testid="fiok-torles-szo"
          />
          <AuthHiba
            hiba={
              allapot?.state === "error"
                ? t(`account.delete.error.${allapot.error}`)
                : null
            }
            data-testid="fiok-torles-hiba"
          />
          <div className="flex flex-col gap-2 small:flex-row small:items-center small:gap-4">
            <button
              type="submit"
              className="fiok-sarok flex h-[46px] w-full items-center justify-center bg-acr-ink text-[13.5px] font-semibold text-acr-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--acr-color-heritage)] small:h-[44px] small:w-[240px]"
              data-testid="fiok-torles-vegleges"
            >
              {t("account.delete.submit")}
            </button>
            <button
              type="button"
              onClick={() => setNyitva(false)}
              className="text-[13.5px] text-acr-ink underline underline-offset-4"
              data-testid="fiok-torles-megse"
            >
              {t("account.delete.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setNyitva(true)}
          className="fiok-gomb-halk flex h-[44px] w-full items-center justify-center border border-acr-line text-[13.5px] font-semibold text-acr-ink small:w-[180px]"
          data-testid="fiok-torles-nyitas"
        >
          {t("account.delete.open")}
        </button>
      )}
    </section>
  )
}
