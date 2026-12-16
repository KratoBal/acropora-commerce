"use client"

import { cegAdatKereses } from "@lib/data/ceg-adat"
import { adoszamTorzs, type CegTalalat } from "@lib/util/ceg-adat"
import { useEffect, useRef } from "react"

/** Ennyi ido a legutolso billentyu utan indul a kereses (a gepelés kozben nem keresunk). */
export const CEGADAT_KESLELTETES_MS = 500

/**
 * A CEG ADATAI AZ ADOSZAMBOL, A MEZO MELLETT (acrobot 75504). Ha az adoszam HELYES ALAKU (nyolc jegy, ellenorzo szamjegy, nem keres felig beirt szamra), a kereses `CEGADAT_KESLELTETES_MS` utan indul, es CSAK
 * talalatnal hivja az `onTalalat`-ot: minden mas eset (nem talalt, nem elerheto, foglalt, hiba) a kezzel kitoltott urlap. Ugyanarra a torzsre egyszer keres (a kitoltes utan a vevo javithat, es a javitast nem irja
 * felul egy ujabb talalat); a szam megvaltozasa uj keresest ad. `aktiv` hamis: nem keres (pl. nem ceges vasarlas).
 */
export function useCegKereses(
  adoszam: string,
  aktiv: boolean,
  onTalalat: (talalat: CegTalalat) => void,
) {
  // a mar beirt (mentett, kosaron allo) szamra nem keresunk: csak a vevo VALTOZTATASA indit keresest
  const utolso = useRef<string | null>(adoszamTorzs(adoszam))
  const kezelo = useRef(onTalalat)
  useEffect(() => {
    kezelo.current = onTalalat
  })

  useEffect(() => {
    const torzs = adoszamTorzs(adoszam)
    if (!aktiv || !torzs || torzs === utolso.current) return
    let megszunt = false
    const ora = window.setTimeout(async () => {
      utolso.current = torzs
      try {
        const valasz = await cegAdatKereses(torzs)
        if (!megszunt && valasz.status === "found") kezelo.current(valasz)
        // nincs talalat: ha a szam kozben nem valtozott, a kovetkezo (kezi) javitas utan sem keresunk ujra
      } catch {
        utolso.current = null
      }
    }, CEGADAT_KESLELTETES_MS)
    return () => {
      megszunt = true
      window.clearTimeout(ora)
    }
  }, [adoszam, aktiv])
}
