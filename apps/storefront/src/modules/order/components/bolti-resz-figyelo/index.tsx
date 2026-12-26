"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef } from "react"

import { vedFelBoltiRendelest } from "@lib/data/bolti-resz"

export const FRISSITES_MS = 30_000
/** 40 perc: a 30 perces hatar utan meg egy darabig; utana a lap ujratoltese friss. */
export const FRISSITES_KOR = 80

/**
 * A LAP MAGATOL FRISSUL, AMIG A BOLTI RESZ HIANYZIK (a4be01b3): a szerver-oldal
 * ujrakeri az allapotot. Amikor a rendeles letrejott (`kesz`), a megtekintesi
 * suti boviteset keri, es egyszer ujrarajzol: onnantol a lap mindket rendelest
 * mutatja.
 */
export default function BoltiReszFigyelo({
  orderId,
  kesz,
}: {
  orderId: string
  kesz: boolean
}) {
  const router = useRouter()
  const felveve = useRef(false)

  useEffect(() => {
    if (kesz) {
      if (felveve.current) return
      felveve.current = true
      vedFelBoltiRendelest(orderId)
        .then((bovult) => {
          if (bovult) router.refresh()
        })
        .catch(() => undefined)
      return
    }
    let kor = 0
    const idozito = setInterval(() => {
      router.refresh()
      if (++kor >= FRISSITES_KOR) clearInterval(idozito)
    }, FRISSITES_MS)
    return () => clearInterval(idozito)
  }, [kesz, orderId, router])

  return null
}
