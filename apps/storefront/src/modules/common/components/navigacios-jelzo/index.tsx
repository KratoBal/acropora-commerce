"use client"

import { useSyncExternalStore } from "react"

import { navigacioFolyik, navigacioraFigyel } from "./allapot"

/**
 * THE BAR ON TOP OF THE PAGE WHILE A CLICKED LINK'S PAGE IS BEING MADE. Links no longer fetch their page in advance (`szandek-link`), so a
 * freshly made page can take a moment, and without a sign the buyer clicks again. Not a `loading.tsx`: with that the answer starts before
 * the page is known, and a missing product would answer 200 instead of 404. The bar appears after a short delay (`globals.css`), so a page
 * that is ready does not flash it.
 */
const NavigaciosJelzo = () => {
  const folyik = useSyncExternalStore(
    navigacioraFigyel,
    navigacioFolyik,
    () => false,
  )
  return folyik ? (
    <div
      aria-hidden
      className="navigacios-jelzo"
      data-testid="navigacios-jelzo"
    />
  ) : null
}

export default NavigaciosJelzo
