"use client"

import {
  bongeszoTarolo,
  megerositettMod,
} from "@lib/util/szallitas-megerosites"
import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"

/**
 * A FIZETESI LEPES NEM NYILIK MEGEROSITETLEN SZALLITASI MODDAL (Balazs 2026-12-16 19:25, acrobot 75523; barracuda #1126, mert a lepes vedelme a TENYLEGES fizetesi oldalon hianyzott): a fizetesi oldal
 * (`/checkout?step=payment`) nem rajzolja a szallitasi lepest, ezert az ottani visszaugras a szallitasi lepes komponensebe esett volna, ami ezen az oldalon nincs ott (merve a teszten: a megerositetlen
 * modu kosarral a fizetesi oldal vegig nyitva maradt). Ez a kis vedo a fizetesi oldalon fut: ha a kosarban van szallitasi mod, de a vevo ebben a bongeszo munkamenetben nem erositette meg, a szallitasi
 * lepesre ugrik (`replace`: a Vissza gomb nem hurkol). Mod nelkul (ajandekkartya) nem csinal semmit.
 *
 * UGYANIGY A HIANYZO TELEFONSZAMNAL (kartya 125456f5): futaros mod hasznalhato szam nelkul (egy a telepites elott megkezdett penztar is) a Szallitas lepesre megy
 * vissza, ahol a mezo es a mondata varja.
 */
export default function SzallitasMegerositesVedo({
  kosarId,
  kosarMod,
  kosarTetelek,
  telefonHianyzik = false,
}: {
  kosarId: string
  /** a kosar szallitasi modjanak opcio-azonositoja, vagy `null` */
  kosarMod: string | null
  /** a kosar tartalmanak ujjlenyomata (`kosarTetelUjjlenyomat`): a valasztas ehhez kotott */
  kosarTetelek: string
  /** futaros mod all a kosarban, es nincs hozza hasznalhato telefonszam (`hianyzikASzallitasiTelefon`) */
  telefonHianyzik?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  useEffect(() => {
    if (!kosarMod) return
    if (
      !telefonHianyzik &&
      megerositettMod(bongeszoTarolo(), kosarId, kosarMod, kosarTetelek)
    )
      return
    router.replace(`${pathname}?step=delivery`, { scroll: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kosarId, kosarMod, kosarTetelek, telefonHianyzik])
  return null
}
