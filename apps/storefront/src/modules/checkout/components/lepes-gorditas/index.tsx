"use client"

import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useRef } from "react"

/**
 * A NEW CHECKOUT STEP IS BROUGHT INTO VIEW (card a712c0c7, measured on the test shop 2026-12-26, Chromium and WebKit alike):
 * the steps change the address with `scroll: false`, so the buyer stayed at the pixel where the old button was. On a phone the
 * payment methods stood 1015 px above the screen, and on the review step the order button 199 px above it.
 *
 * The title of the step (`data-lepes-cim="<step>"`) is scrolled to and takes the focus. It does so only for a step the buyer
 * caused: not on the first load (the return from the bank is one), not on the guard redirect that follows a load, not on the
 * browser's Back and Forward (the browser restores its own position), and not on anything that leaves the step as it was.
 *
 * THE CHECKOUT'S MESSAGE OUTRANKS THE TITLE (barracuda, #1297): when `PenztarUzenet` is on the page it says why the buyer
 * is on this step, and it brings itself into view and takes the focus. This component runs after it (it stands later in the
 * layout), so it would take both away: it does nothing while the message is up.
 *
 * It lives in the checkout LAYOUT: the payment step draws a different tree from the other three, so a component inside the
 * page would mount again on the change it has to see.
 */
function Gorditas() {
  const lepes = useSearchParams().get("step")
  const elozo = useRef(lepes)
  const vevoNyultHozza = useRef(false)
  const elozmenybol = useRef(false)

  useEffect(() => {
    const nyult = () => {
      vevoNyultHozza.current = true
      elozmenybol.current = false
    }
    const vissza = () => {
      elozmenybol.current = true
    }
    document.addEventListener("pointerdown", nyult, true)
    document.addEventListener("keydown", nyult, true)
    window.addEventListener("popstate", vissza)
    return () => {
      document.removeEventListener("pointerdown", nyult, true)
      document.removeEventListener("keydown", nyult, true)
      window.removeEventListener("popstate", vissza)
    }
  }, [])

  useEffect(() => {
    if (elozo.current === lepes) return
    elozo.current = lepes
    if (!lepes || !vevoNyultHozza.current || elozmenybol.current) return
    if (document.querySelector("[data-penztar-uzenet]")) return

    const cim = document.querySelector<HTMLElement>(
      `[data-lepes-cim="${CSS.escape(lepes)}"]`,
    )
    if (!cim) return

    // At once, never animated: the step swaps the content under the page, and WebKit drops a smooth scroll when the document
    // shrinks on the way (measured at 1440: it stopped at the new bottom, the payment title 698 px above the screen).
    cim.scrollIntoView({ behavior: "instant", block: "start" })
    cim.focus({ preventScroll: true })
  }, [lepes])

  return null
}

const LepesGorditas = () => (
  <Suspense fallback={null}>
    <Gorditas />
  </Suspense>
)

export default LepesGorditas
