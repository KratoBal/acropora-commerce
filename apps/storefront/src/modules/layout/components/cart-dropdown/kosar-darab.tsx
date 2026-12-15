"use client"

import { useEffect, useRef, useState } from "react"

/**
 * A KOSAR-SZAMLALO JELVENY ("pottyenes", Picasso Mozgas, SPEC B): amikor a darabszam VALTOZIK, a jelveny egyszer ×1,28-ra nagyodik es visszaall (360 ms, rugos gorbe; csak `transform`, a `kosar-bump` a tokenek
 * fajljaban all, es csokkentett mozgasnal kikapcsol). A betöltés ELSO erkezese (0 -> N, amig a kosar kliensoldalon megjon) NEM valtozas: nem pottyen. Az ar es a szoveg nem mozog.
 */
export function KosarDarab({
  darab,
  betoltve,
}: {
  darab: number
  /** Megjott-e mar a kosar: amig nem, a darabszam nem hir, hanem alapertek. */
  betoltve: boolean
}) {
  const elozo = useRef<number | null>(null)
  const [kor, setKor] = useState(0)
  useEffect(() => {
    if (betoltve && elozo.current !== null && elozo.current !== darab) {
      setKor((k) => k + 1)
    }
    elozo.current = betoltve ? darab : null
  }, [darab, betoltve])
  return (
    <span
      // a kulcs a korrel valt: a kimeno animacio ujrainduljon, ha egymas utan ketszer valtozik
      key={kor}
      aria-hidden="true"
      className={`inline-grid h-[22px] min-w-[22px] place-items-center rounded-full bg-tk-count px-1.5 font-num text-small font-bold text-white${kor > 0 ? " kosar-bump" : ""}`}
      data-testid="nav-cart-darab"
    >
      {darab}
    </span>
  )
}
