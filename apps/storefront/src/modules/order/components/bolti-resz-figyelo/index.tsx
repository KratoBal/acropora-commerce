"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef } from "react"

import { vedFelBoltiRendelest } from "@lib/data/bolti-resz"

export const FRISSITES_MS = 30_000
/** 40 perc: a 30 perces hatar utan meg egy darabig; utana a lap ujratoltese friss. */
export const FRISSITES_KOR = 80

/**
 * A LAP MAGATOL FRISSUL, AMIG A BOLTI RESZ HIANYZIK (a4be01b3): a szerver-oldal
 * ujrakeri az allapotot (akkor is, ha a lekerdezes hibazott). Amikor a rendeles
 * letrejott (`kesz`), a megtekintesi suti boviteset keri, es ha sikerult,
 * egyszer ujrarajzol: onnantol a lap mindket rendelest mutatja.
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
    // kesz: bovites, es egyszeri hiba utan a kovetkezo korben ujra
    let folyamatban = false
    const bovit = () => {
      if (felveve.current || folyamatban) return
      folyamatban = true
      vedFelBoltiRendelest(orderId)
        .then((bovult) => {
          if (!bovult) return
          felveve.current = true
          router.refresh()
        })
        .catch(() => undefined)
        .finally(() => {
          folyamatban = false
        })
    }
    if (kesz) bovit()
    let kor = 0
    const idozito = setInterval(() => {
      if (kesz) bovit()
      else router.refresh()
      if (++kor >= FRISSITES_KOR) clearInterval(idozito)
    }, FRISSITES_MS)
    return () => clearInterval(idozito)
  }, [kesz, orderId, router])

  return null
}
