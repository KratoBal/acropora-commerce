"use client"

import { useEffect, useSyncExternalStore } from "react"

/**
 * THE SENTENCE THE BOX ABOVE THE STEP SHOWS NOW (`PenztarUzenet`), so that the
 * line under a button does not say it a second time (measured on the test shop
 * with a plain card cart, where the button stays where it was).
 */
type Doboz = { mondat: string; elem: HTMLElement }

let doboz: Doboz | null = null
const figyelok = new Set<() => void>()
const ertesit = () => figyelok.forEach((figyelo) => figyelo())
const feliratkozas = (figyelo: () => void) => {
  figyelok.add(figyelo)
  return () => {
    figyelok.delete(figyelo)
  }
}

export function dobozBe(uj: Doboz): () => void {
  doboz = uj
  ertesit()
  return () => {
    if (doboz !== uj) return
    doboz = null
    ertesit()
  }
}

/**
 * The line a button may draw: nothing when the box already says it, and then the
 * box is brought into view. The box alone would not scroll on a second refusal
 * with the same sentence: nothing about it changes.
 */
export function useSajatSor(hiba: string | null): string | null {
  const mondat = useSyncExternalStore(
    feliratkozas,
    () => doboz?.mondat ?? null,
    () => null,
  )
  const aDobozban = !!hiba && hiba === mondat
  useEffect(() => {
    if (aDobozban) doboz?.elem.scrollIntoView?.({ block: "center" })
  }, [aDobozban])
  return aDobozban ? null : hiba
}
