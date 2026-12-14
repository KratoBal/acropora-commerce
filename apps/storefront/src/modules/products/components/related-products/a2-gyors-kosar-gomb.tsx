"use client"

import { useState } from "react"

import { addToCart } from "@lib/data/cart"
import {
  merokodEsemeny,
  type MerokodEsemeny,
} from "@lib/util/merokod-esemenyek"
import { kosarValtozott } from "@modules/layout/components/kosar-allapot/kosar-esemeny"
import { BTN_SECONDARY } from "@modules/common/megjelenes"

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
  allapotSzoveg = "",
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
  /** A bejelentes mondata a sikeres tetel utan ("Kosárba téve: <terméknév>"); a lathatatlan allapotsor mondja ki. */
  allapotSzoveg?: string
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
        className={`${BTN_SECONDARY} w-full disabled:opacity-60 ${allapot === "kesz" ? "!border-tk-ok !bg-tk-ok !text-white" : ""}`}

        data-testid="a2-kosarba"
      >
        {allapot === "kesz" ? kesz : felirat}
      </button>
      {/* A "KOSARBA TETEL" BEJELENTESE KULON, LATHATATLAN SOR (barracuda 72114): a gomb szovegvaltasat a felolvasok nem mindig mondjak ki, foleg ha a fokusz mar mashol van */}
      <span role="status" className="sr-only" data-testid="a2-kosarba-allapot">
        {allapot === "kesz" ? allapotSzoveg : ""}
      </span>
      {hiba ? (
        <p className="mt-1 text-small text-[#b42318]" role="alert">
          {hiba}
        </p>
      ) : null}
    </div>
  )
}
