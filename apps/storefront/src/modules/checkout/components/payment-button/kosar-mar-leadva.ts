import { tovabbHaMarLeadva } from "@lib/data/cart"
import type { Key } from "@lib/i18n/dictionary"
import { unstable_rethrow } from "next/navigation"

/**
 * A KOSAR MAR RENDELES? (2dbd6e5f: a leadas valasza elveszett, es a vevo a
 * kosarnal ragadt: "nem sikerult rogziteni az ASZF-et"). `leadva: true`: a
 * fizeto gomb nem folytatja, a `tovabbHaMarLeadva` a visszaigazolasra visz (ha
 * nem tud, `hiba` mondja meg miert). Ha a kerdes maga sem megy at, `false`: a
 * gomb ugy viselkedik, mint eddig.
 */
export async function kosarMarLeadva(countryCode: string): Promise<{
  leadva: boolean
  hiba?: { uzenet: string; kod?: Key; parameterek?: Record<string, string> }
}> {
  try {
    const valasz = await tovabbHaMarLeadva(countryCode)
    // atiranyitasnal a szerver-muvelet nem ad vissza erteket
    if (!valasz) return { leadva: true }
    if (!valasz.leadva) return { leadva: false }
    return {
      leadva: true,
      ...(valasz.eredmeny && !valasz.eredmeny.ok
        ? { hiba: valasz.eredmeny }
        : {}),
    }
  } catch (hiba) {
    unstable_rethrow(hiba)
    return { leadva: false }
  }
}
