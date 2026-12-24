"use client"

import { useSyncExternalStore } from "react"

import type { Tar } from "@lib/sutyerak/allapot"

/** A store of `lib/sutyerak/allapot` read by a component. */
export const useTar = <T>(t: Tar<T>): T =>
  useSyncExternalStore(t.figyel, t.most, t.kezdo)

export const TELEFON = "(max-width: 1023px)"

export const telefonE = (): boolean =>
  typeof window !== "undefined" && !!window.matchMedia?.(TELEFON).matches

const figyelTelefon = (hivando: () => void) => {
  const m = window.matchMedia?.(TELEFON)
  m?.addEventListener?.("change", hivando)
  return () => m?.removeEventListener?.("change", hivando)
}

/** Whether the screen is a phone's, followed while it changes. */
export const useTelefon = (): boolean =>
  useSyncExternalStore(figyelTelefon, telefonE, () => false)
