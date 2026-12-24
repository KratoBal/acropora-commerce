"use client"

import Image from "next/image"
import { createPortal } from "react-dom"

import { useTranslate } from "@lib/i18n/use-translate"
import { ablakNyitva, termekcsikHelye } from "@lib/sutyerak/allapot"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_SECONDARY, LINK } from "@modules/common/megjelenes"
import { useVasarlas } from "@modules/products/components/vasarlas/kontextus"
import { useSavKosar } from "@modules/products/components/vasarlas/sav-kosar"

import { telefonE, useTar } from "./hasznalat"

/**
 * "EZT NEZED MOST" (kartya 99a83bee, Picasso jobb-sarok/3-valasz-termeklap): a nyitott ablak gepen a termeklap Kosarba gombjat takarja, telefonon az egesz lapot, ezert az ablak tetejen
 * all egy masik, ami UGYANAZT teszi (a beallitott valtozat es darabszam, `useSavKosar`). A termeklap rajzolja az ablakba; zart ablaknal, vagy ha nincs ablak, nem rajzol semmit.
 * Ha a termek most nem rendelheto, a csik gomb nelkul all; ha elobb valasztani kell, az ablak bezarul, es a lap a valasztohoz ugrik.
 */
export default function SutyerakTermekcsik() {
  const t = useTranslate()
  const hely = useTar(termekcsikHelye)
  const a = useVasarlas()
  const termek = a?.product
  const sav = useSavKosar({ valasztasElott: () => ablakNyitva.legyen(false) })
  if (!hely || !termek || !sav) return null
  // a lap fo gombja ilyenkor "Nincs raktaron", "Hasonlo peldanyok" vagy tiltott; valasztas elott az `availability` meg nem a termeke (barracuda, #1236)
  const nemKaphato =
    !!a.selectedVariant && (a.availability !== "KAPHATO" || !!a.masKosaraban)

  const nev = termek.title ?? ""
  const kep = termek.thumbnail ?? termek.images?.[0]?.url
  return createPortal(
    <div
      className="flex items-center gap-3 border-b border-tk-line px-4 py-3"
      data-testid="sutyerak-termekcsik"
      // a portal esemenyei a termeklaphoz mennek, nem az ablakhoz, ezert annak az Escape-je itt nem hallatszik
      onKeyDown={(e) => {
        if (e.key === "Escape") ablakNyitva.legyen(false)
      }}
    >
      {kep ? (
        <Image
          src={kep}
          alt=""
          width={52}
          height={64}
          className="h-16 w-[52px] flex-none rounded-md object-contain"
        />
      ) : null}
      <div className="min-w-0 flex-1 font-text">
        <div className="text-[13px] leading-[18px] text-tk-muted">
          {sav.hozzaadva ? (
            <LocalizedClientLink
              href="/cart"
              // telefonon az ablak az egesz lapot takarja, a kosarat is takarna
              onClick={() => {
                if (telefonE()) ablakNyitva.legyen(false)
              }}
              // a koppintasi terulet 44 px, a szoveg kicsi marad
              className={`${LINK} relative before:absolute before:inset-x-0 before:-inset-y-[13px] before:content-['']`}
            >
              {t("product.stickyOpenCart")}
            </LocalizedClientLink>
          ) : (
            t("product.viewingNow")
          )}
        </div>
        <strong className="line-clamp-2 text-[14px] font-semibold leading-[19px]">
          {nev}
        </strong>
        {sav.osszeg ? (
          <span className="mt-0.5 block font-num text-[15px] font-semibold leading-5">
            {sav.tobbDarab ? `${sav.tobbDarab.darab} · ` : ""}
            {sav.osszeg}
          </span>
        ) : null}
        {sav.hiba ? (
          <p role="alert" className="text-small text-[#b42318]">
            {sav.hiba}
          </p>
        ) : null}
        <span role="status" className="sr-only">
          {sav.kesz ? t("ujKezdolap.addedNamed", { name: nev }) : ""}
        </span>
      </div>
      {sav.tiltva || nemKaphato ? null : (
        <button
          type="button"
          disabled={sav.toltes}
          onClick={() => void sav.kattintas()}
          className={`${BTN_SECONDARY} min-w-[92px] max-w-[112px] flex-none !px-3 leading-tight disabled:opacity-60 ${sav.kesz ? "!border-tk-ok !bg-tk-ok !text-white" : ""}`}
        >
          {sav.felirat}
        </button>
      )}
    </div>,
    hely,
  )
}
