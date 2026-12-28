"use client"

import type React from "react"

import { useParams, usePathname } from "next/navigation"

import { signout } from "@lib/data/customer"
import { useTranslate } from "@lib/i18n/use-translate"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_SECONDARY } from "@modules/common/megjelenes"
import { torles as chatTorles } from "@modules/sutyerak/beszelgetes"

import {
  FIOK_PONTOK,
  aktivPont,
  fiokCim,
  fiokLeiras,
  reszletekUtvonal,
} from "./pontok"

/**
 * A FIOK FEJE (257:17): "FIÓKOM" felulcim es a lap cime. Mobilon (257:218)
 * nincs felulcim, a cim 600/25.
 */
export function FiokFej() {
  const t = useTranslate()
  const utvonal = usePathname() ?? ""
  const { countryCode } = useParams() as { countryCode: string }
  const leiras = fiokLeiras(utvonal, countryCode, t)
  return (
    <div className="flex flex-col gap-[5px]">
      <p className="hidden text-[10.5px] font-semibold uppercase leading-[14px] tracking-[1.1px] text-acr-heritage small:block">
        {t("account.menu.eyebrow")}
      </p>
      <h1
        className="text-[25px] font-semibold leading-[33px] text-acr-ink small:text-[34px] small:leading-[44px]"
        data-testid="fiok-cim"
      >
        {fiokCim(utvonal, countryCode, t)}
      </h1>
      {leiras ? (
        <p
          className="text-[13px] leading-[17px] text-acr-slate small:text-[14px] small:leading-[20px]"
          data-testid="fiok-leiras"
        >
          {leiras}
        </p>
      ) : null}
    </div>
  )
}

/** Sign out of the account from anywhere in it. */
function useKilepes() {
  const { countryCode } = useParams() as { countryCode: string }
  return () => {
    // nothing of this visitor's chat may stay for the next person on the computer
    chatTorles()
    return signout(countryCode)
  }
}

/** The phone's sign-out, at the bottom of the Profile page; the desktop has it under the menu. */
export function MobilKijelentkezes() {
  const t = useTranslate()
  const kilepes = useKilepes()
  return (
    <button
      type="button"
      onClick={kilepes}
      className={`${BTN_SECONDARY} mt-4 w-full small:hidden`}
      data-testid="logout-button-mobile"
    >
      {t("account.menu.logout")}
    </button>
  )
}

/**
 * A FIOK MENUJE. Asztalon (257:21) 244 px-es oszlop, 46 px-es sorok 2 px
 * kozzel: az aktiv kod (mist) hatteru, CSAK BAL OLDALT 3 px-es rez savval
 * (257:22), 600; a tobbi shell hatteru, keret nelkul (a keretvastagsag 0),
 * 400 pala. Mobilon (257:219) vizszintes fulsor,
 * 28 px-es fulekkel, gorgetheto.
 *
 * A KIJELENTKEZES a keretben nincs, de a fiok funkcioja: asztalon a menu alatt
 * all, szovegkent; mobilon a Profil oldal aljan (`MobilKijelentkezes`), mert a
 * fulsor vegen 390 pixelen levagodott (Picasso 2026-12-28, 16. sor).
 */
export default function FiokMenu() {
  const t = useTranslate()
  const utvonal = usePathname() ?? ""
  const { countryCode } = useParams() as { countryCode: string }
  const aktiv = aktivPont(utvonal, countryCode)
  const kilepes = useKilepes()

  return (
    <nav aria-label={t("account.menu.navLabel")} className="font-acr-sans">
      <ul
        className="flex gap-[6px] overflow-x-auto small:hidden"
        data-testid="mobile-account-nav"
      >
        {FIOK_PONTOK.map((pont) => (
          <li key={pont.href} className="shrink-0">
            <LocalizedClientLink
              href={pont.href}
              aria-current={aktiv === pont.href ? "page" : undefined}
              className={
                "fiok-sarok flex h-[28px] items-center border px-2 text-[10.5px] leading-[14px] text-acr-ink " +
                (aktiv === pont.href
                  ? "border-acr-heritage bg-acr-mist font-semibold"
                  : "border-acr-line bg-acr-shell")
              }
            >
              {t(pont.mobilCimke)}
            </LocalizedClientLink>
          </li>
        ))}
      </ul>

      <div
        className="hidden flex-col gap-4 small:flex"
        data-testid="account-nav"
      >
        <ul className="flex flex-col gap-[2px]">
          {FIOK_PONTOK.map((pont) => (
            <li key={pont.href}>
              <LocalizedClientLink
                href={pont.href}
                aria-current={aktiv === pont.href ? "page" : undefined}
                className={
                  "flex h-[46px] items-center px-3 text-[13.5px] leading-[18px] " +
                  (aktiv === pont.href
                    ? "border-l-[3px] border-acr-heritage bg-acr-mist font-semibold text-acr-ink"
                    : "bg-acr-shell text-acr-slate hover:text-acr-ink")
                }
                data-testid={pont.testId}
              >
                {t(pont.cimke)}
              </LocalizedClientLink>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={kilepes}
          className="self-start px-3 text-[13.5px] leading-[18px] text-acr-slate underline underline-offset-2 hover:text-acr-ink"
          data-testid="logout-button"
        >
          {t("account.menu.logout")}
        </button>
      </div>
    </nav>
  )
}

/**
 * A FIOK KERETE, UTVONAL SZERINT. A legtobb lapon fej, menu es tartalom
 * (257:3). A rendeles reszletei (249:96) sajat keretben allnak: menu es kozos
 * fej nelkul, a teljes szelessegben; a lap a sajat fejet rajzolja.
 */
export function FiokKeret({ children }: { children: React.ReactNode }) {
  const utvonal = usePathname() ?? ""
  const { countryCode } = useParams() as { countryCode: string }

  if (reszletekUtvonal(utvonal, countryCode)) {
    return <div data-testid="fiok-reszletek-keret">{children}</div>
  }

  return (
    <>
      <div className="small:pb-[20px]">
        <FiokFej />
      </div>
      <div className="flex flex-col gap-3 small:grid small:grid-cols-[244px_minmax(0,1fr)] small:gap-7">
        <div>
          <FiokMenu />
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </>
  )
}
