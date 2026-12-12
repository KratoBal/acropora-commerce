"use client"

import { useEffect, useState } from "react"

import {
  megnezettKiegeszitok,
  type MegnezettKartya,
} from "@lib/data/uj-kezdolap-megnezett"
import { useTranslate } from "@lib/i18n/use-translate"
import { utolsoMegnezett } from "@lib/util/megnezett"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Thumbnail from "@modules/products/components/thumbnail"

/**
 * A "MERT A ... TERMEKET NEZTED" SOR (A v2; acrobot 71375): a vevo UTOLSO megnezett termekenek gondozott kiegeszitoi. A megnezett termek a BONGESZOBOL jon (`localStorage`, a termeklap jegyzi);
 * ures elozmenynel, ismeretlen termeknel vagy kiegeszito nelkuli termeknel a sor NEM jelenik meg (a latogato nem lat ures cimet). A lekerdezes egy szerver-muvelet: csak a handle megy ki.
 */
export default function MertEztNezted({
  countryCode,
}: {
  countryCode: string
}) {
  const t = useTranslate()
  const [adat, setAdat] = useState<{
    cim: string
    termekek: MegnezettKartya[]
  } | null>(null)

  useEffect(() => {
    let aktiv = true
    let tarolo: Storage | undefined
    try {
      tarolo = window.localStorage
    } catch {
      tarolo = undefined
    }
    const utolso = utolsoMegnezett(tarolo)
    if (!utolso) return
    void megnezettKiegeszitok(utolso.handle, countryCode)
      .then((valasz) => {
        if (aktiv)
          setAdat(
            valasz ? { ...valasz, cim: valasz.cim || utolso.title } : null,
          )
      })
      .catch(() => undefined)
    return () => {
      aktiv = false
    }
  }, [countryCode])

  if (!adat) return null
  // a cim sablonja a nyelve (a nev a sorrendben mashol all); a nev kiemelve, ezert a jelolo mentén vagjuk ketto
  const cimReszek = t("ujKezdolap.viewedTitle", { name: "\u0001" }).split(
    "\u0001",
  )
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-mert-ezt-nezted"
    >
      <h2 className="text-[22px] font-semibold text-[#1b2733]">
        {cimReszek[0]}
        <span className="text-[#c4571f]">{adat.cim}</span>
        {cimReszek[1]}
        <span className="ml-3 text-[13px] font-normal text-[#6b7885]">
          {t("ujKezdolap.viewedHint")}
        </span>
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-6">
        {adat.termekek.map((termek) => (
          <li key={termek.id}>
            <LocalizedClientLink
              href={`/products/${termek.handle}`}
              className="block rounded-[4px] border border-[#dfe5ea] bg-white p-3 text-[#1b2733] hover:border-[#17426a]"
            >
              <Thumbnail
                thumbnail={termek.thumbnail}
                alt={termek.title}
                size="square"
              />
              <p className="mt-2 line-clamp-2 text-[13px] leading-5">
                {termek.title}
              </p>
              {termek.ar ? (
                <p className="mt-1 text-[14px] font-semibold">{termek.ar}</p>
              ) : null}
            </LocalizedClientLink>
          </li>
        ))}
      </ul>
    </section>
  )
}
