"use client"

import { useEffect, useState } from "react"

import { megnezettKartyak } from "@lib/data/megnezett-termekek"
import type { MegnezettKartya } from "@lib/data/uj-kezdolap-megnezett"
import { useTranslate } from "@lib/i18n/use-translate"
import { MEGNEZETT_KULCS } from "@lib/util/megnezett"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import Thumbnail from "@modules/products/components/thumbnail"

/**
 * A "NEMREG NEZTED" SOR AZ A V2 TERMEKOLDALON (card e9517f61, mockup: `irany-A/termek.html`): a vevo MAS, korabban megnezett termekei a BONGESZOBOL (localStorage; a termeklap jegyzi), a mostani termek nelkul.
 * Ures elozmenynel vagy ha csak a mostani termek all benne, a sor nem jelenik meg. A szerver csak a handle-ket kapja, kerelesenkent, tarolas nelkul.
 */
export default function NemregNezted({
  countryCode,
  aktualisHandle,
}: {
  countryCode: string
  aktualisHandle: string
}) {
  const t = useTranslate()
  const [kartyak, setKartyak] = useState<MegnezettKartya[]>([])

  useEffect(() => {
    let aktiv = true
    let handles: string[] = []
    try {
      const nyers = window.localStorage.getItem(MEGNEZETT_KULCS)
      const lista = nyers ? (JSON.parse(nyers) as unknown) : []
      if (Array.isArray(lista))
        handles = lista.flatMap((e) =>
          e && typeof e.handle === "string" ? [e.handle as string] : [],
        )
    } catch {
      handles = []
    }
    const masok = handles.filter((h) => h !== aktualisHandle)
    if (masok.length === 0) return
    void megnezettKartyak(masok, countryCode)
      .then((lista) => {
        if (aktiv) setKartyak(lista)
      })
      .catch(() => undefined)
    return () => {
      aktiv = false
    }
  }, [countryCode, aktualisHandle])

  if (kartyak.length === 0) return null
  return (
    <section className="content-container py-8" data-testid="nemreg-nezted">
      <h2 className="text-[22px] font-semibold text-[#1b2733]">
        {t("ujKezdolap.recentTitle")}
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-6">
        {kartyak.map((termek) => (
          <li key={termek.id}>
            <LocalizedClientLink
              href={`/termek/${termek.handle}`}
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
