"use client"

import { useEffect, useState } from "react"

/**
 * HOW MUCH OF THE BOTTOM OF THE SCREEN IS TAKEN. The bars that sit there (the cookie banner, the phone's cart bars) carry
 * `data-also-sav`; the figure stands above the tallest of them. Zero when there is none.
 */
export function alsoSavMagassag(doc: Document, magassag: number): number {
  let legnagyobb = 0
  doc.querySelectorAll<HTMLElement>("[data-also-sav]").forEach((sav) => {
    // the cart page's bar is a plain block on a desktop: only a fixed one covers the corner
    if (doc.defaultView?.getComputedStyle(sav).position !== "fixed") return
    const r = sav.getBoundingClientRect()
    // slid out of the screen, or not reaching its bottom: it covers nothing there
    if (r.height <= 0 || r.bottom < magassag - 1 || r.top >= magassag) return
    legnagyobb = Math.max(legnagyobb, magassag - r.top)
  })
  return Math.round(legnagyobb)
}

/**
 * THE PRODUCT PAGE'S OWN „Kosárba" ROW IN THE BOTTOM STRIP: the figure steps aside so it never covers it (design notes:
 * the bottom 124 px on a phone, 136 px on a desktop).
 */
export function kosarSorLent(
  doc: Document,
  magassag: number,
  sav: number,
): boolean {
  return Array.from(
    doc.querySelectorAll('[data-testid="add-product-button"]'),
  ).some((gomb) => {
    const r = gomb.getBoundingClientRect()
    return r.height > 0 && r.bottom > magassag - sav && r.top < magassag
  })
}

/**
 * A PAGE'S OWN CONTROL UNDER THE FIGURE: the buttons of a row marked `data-sarok-szabad` (the home carousel's arrows, dots
 * and pause), or a block of text marked `data-sarok-szoveg` (the order summary). The figure steps aside only while its box, its X or
 * its drawing would lie over one of them. It is hidden with `visibility`, so its box is still there to compare with.
 */
export function vezerloASarokban(doc: Document): boolean {
  const figura = Array.from(
    doc.querySelectorAll(".sk-sarok, .sk-sarok .sk-rejt, .sk-sarok .sk-rajz"),
  )
    .map((elem) => elem.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0)
  return Array.from(
    doc.querySelectorAll("[data-sarok-szabad] button, [data-sarok-szoveg]"),
  ).some((gomb) => {
    const g = gomb.getBoundingClientRect()
    return (
      g.width > 0 &&
      figura.some(
        (f) =>
          g.left < f.right &&
          g.right > f.left &&
          g.top < f.bottom &&
          g.bottom > f.top,
      )
    )
  })
}

export type Also = { hely: number; felreall: boolean }

/** Both, followed while the page scrolls, resizes or changes. `sav`: the strip to watch for the buy row, 0 to not watch. */
export function useAlsoHely(sav: number): Also {
  const [also, setAlso] = useState<Also>({ hely: 0, felreall: false })

  useEffect(() => {
    let kocka = 0
    let elozoHely = 0
    const merj = () => {
      kocka = 0
      const magassag = window.innerHeight
      const hely = alsoSavMagassag(document, magassag)
      const felreall =
        (sav > 0 && kosarSorLent(document, magassag, sav)) ||
        vezerloASarokban(document)
      setAlso((most) =>
        most.hely === hely && most.felreall === felreall
          ? most
          : { hely, felreall },
      )
      // a bar appeared or left: the figure moves with it, so what it covers is measured again from its new place
      if (hely !== elozoHely) {
        elozoHely = hely
        kerj()
      }
    }
    const kerj = () => {
      if (!kocka) kocka = window.requestAnimationFrame(merj)
    }
    merj()
    window.addEventListener("scroll", kerj, { passive: true })
    window.addEventListener("resize", kerj)
    // the sliding cart bar reaches its place only when its transition ends
    document.addEventListener("transitionend", kerj)
    const figyelo = new MutationObserver(kerj)
    figyelo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-latszik", "data-nezet"],
    })
    return () => {
      window.cancelAnimationFrame(kocka)
      window.removeEventListener("scroll", kerj)
      window.removeEventListener("resize", kerj)
      document.removeEventListener("transitionend", kerj)
      figyelo.disconnect()
    }
  }, [sav])

  return also
}
