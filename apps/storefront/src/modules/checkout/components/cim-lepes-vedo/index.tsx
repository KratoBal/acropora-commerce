"use client"

import { olvasCimSzerkeszteset } from "@lib/util/penztar-cim-elovalasztas"
import { bongeszoTarolo } from "@lib/util/szallitas-megerosites"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect } from "react"

/**
 * A BELEPETT VEVO A CIM-LEPESSEL KEZD, HA VAN MENTETT CIME (barracuda #1138 CHANGES; acrobot 75929). A kosar lapi gomb a `getCheckoutStep` szerint lep: ha a kosaron van cim es e-mail, a szallitasi lepesre
 * viszi, a cim-osszefoglalo pedig a kosar regi cimet (egy mintanevet) mutatja, es a rendeles oda menne. Ezert, ha a vevonek van mentett alapertelmezett cime, es ebben a bongeszo munkamenetben meg nem kuldte el a
 * cim-lepest ehhez a kosarhoz, a szallitasi es a fizetesi lepes is a cim-lepesre ugrik vissza (`replace`: a Vissza gomb nem hurkol); ott az urlap a mentett cimmel indul. Vendegnel, mentett cim nelkul
 * (`vanMentettCim` hamis) semmit nem csinal.
 */
export default function CimLepesVedo({
  kosarId,
  vanMentettCim,
}: {
  kosarId: string
  vanMentettCim: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const lepes = useSearchParams().get("step")
  useEffect(() => {
    if (!vanMentettCim) return
    if (lepes !== "delivery" && lepes !== "payment") return
    let elkuldve = false
    try {
      elkuldve = olvasCimSzerkeszteset(bongeszoTarolo(), kosarId)
    } catch {
      // nincs tarolo: a vevo a cim-lepessel kezd (biztonsagos irany)
    }
    if (elkuldve) return
    router.replace(`${pathname}?step=address`, { scroll: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kosarId, vanMentettCim, lepes])
  return null
}
