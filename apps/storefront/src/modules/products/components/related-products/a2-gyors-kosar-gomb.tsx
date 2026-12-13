"use client"

import { useState } from "react"

import { addToCart } from "@lib/data/cart"
import {
  merokodEsemeny,
  type MerokodEsemeny,
} from "@lib/util/merokod-esemenyek"
import { kosarValtozott } from "@modules/layout/components/kosar-allapot/kosar-esemeny"

/**
 * A KARTYA "KOSARBA" GOMBJA (A v2 termekoldal): a termeklap sajat `addToCart` muvelete, EGY darab, ugyanazokkal a szabalyokkal (a rendelesi maximumot, a foglalast a szerver donti). A kosar-allapotot
 * ugyanugy jelzi (`kosarValtozott`), mint a termeklap. A sikertelen tetel mondata a gomb alatt all, szo szerint a muvelet valaszabol; a sikeres a gombon "Kosarban" felirat 2 masodpercig.
 */
export default function GyorsKosarGomb({
  variantId,
  countryCode,
  rendelesiMaximum,
  felirat,
  kesz,
  hibaSzoveg,
  esemeny = null,
}: {
  variantId: string
  countryCode: string
  rendelesiMaximum: number | null
  felirat: string
  kesz: string
  /** A halozati hiba mondata: a kivetel utan a vevo is lasson valamit. */
  hibaSzoveg: string
  /** The `add_to_cart` measurement event of this card's product; sent only after a successful add. */
  esemeny?: MerokodEsemeny | null
}) {
  const [allapot, setAllapot] = useState<"alap" | "folyamatban" | "kesz">(
    "alap",
  )
  const [hiba, setHiba] = useState<string | null>(null)

  const kattintas = async () => {
    if (allapot === "folyamatban") return
    setAllapot("folyamatban")
    setHiba(null)
    try {
      const eredmeny = await addToCart({
        variantId,
        quantity: 1,
        countryCode,
        rendelesiMaximum,
      })
      if (!eredmeny.ok) {
        setHiba(eredmeny.uzenet)
        setAllapot("alap")
        return
      }
      kosarValtozott()
      if (esemeny) merokodEsemeny(esemeny)
      setAllapot("kesz")
      window.setTimeout(() => setAllapot("alap"), 2000)
    } catch {
      setHiba(hibaSzoveg)
      setAllapot("alap")
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void kattintas()}
        disabled={allapot === "folyamatban"}
        className="flex h-11 w-full items-center justify-center rounded-[4px] bg-[#0f2a44] text-[13px] font-semibold uppercase tracking-[0.04em] text-white disabled:opacity-60"
        data-testid="a2-kosarba"
      >
        {allapot === "kesz" ? kesz : felirat}
      </button>
      {hiba ? (
        <p className="mt-1 text-[12px] leading-4 text-[#b42318]" role="alert">
          {hiba}
        </p>
      ) : null}
    </div>
  )
}
