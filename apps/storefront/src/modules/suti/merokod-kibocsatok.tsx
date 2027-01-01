"use client"

import { useEffect } from "react"

import {
  merokodEsemeny,
  type MerokodEsemeny,
} from "@lib/util/merokod-esemenyek"
import { lapSzegmens } from "@lib/util/rum"

/**
 * THE PAGES' SIDE OF THE E-COMMERCE EVENTS (card dc8cabd2 continued; acrobot 71656): three tiny client components that SAY what the page shows. They send nothing:
 * `Merokodok` (the one place with the consent gate, `modules/suti/merokodok.tsx`) decides whether anything leaves. The event is built on the server from the shop's own data
 * (`lib/util/merokod-tetelek.ts`) and arrives here as plain data; `null` (no usable item) says nothing.
 */
const kulcs = (e: MerokodEsemeny | null): string =>
  e
    ? `${e.nev}:${e.tranzakcio ?? ""}:${e.tetelek.map((t) => `${t.id}x${t.quantity}`).join(",")}`
    : ""

/** view_item: once for each product page the visitor lands on. */
export function MerokodTermekNezet({
  esemeny,
}: {
  esemeny: MerokodEsemeny | null
}) {
  const k = kulcs(esemeny)
  useEffect(() => {
    if (esemeny) merokodEsemeny(esemeny)
    // the key stands for the event: the same product page is one view, a navigation to another product is another
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])
  return null
}

const PENZTAR_KULCS = "acr-merokod-penztar"

function penztarKezdete(esemeny: MerokodEsemeny | null, kosar: string): void {
  if (!esemeny || !kosar) return
  try {
    const regi = JSON.parse(
      window.sessionStorage.getItem(PENZTAR_KULCS) ?? "[]",
    )
    const lista: string[] = Array.isArray(regi) ? regi : []
    if (lista.includes(kosar)) return
    window.sessionStorage.setItem(
      PENZTAR_KULCS,
      JSON.stringify([...lista, kosar].slice(-20)),
    )
  } catch {
    // no session storage: one event per mount is still the most the page can do
  }
  merokodEsemeny(esemeny)
}

/** begin_checkout: once per cart and browser session (the steps of the checkout are one beginning, and a return to the page is not another). */
export function MerokodPenztar({
  esemeny,
  kosar,
}: {
  esemeny: MerokodEsemeny | null
  kosar: string
}) {
  useEffect(() => {
    penztarKezdete(esemeny, kosar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kosar])
  return null
}

/**
 * begin_checkout ON THE CART PAGE, when the buyer presses the link to the checkout: no measuring script runs on the checkout itself
 * (`lib/util/kulso-szkript.ts`), so what the checkout says waits for the confirmation page. The capture phase runs before the link leaves the page.
 */
export function MerokodPenztarIndulas({
  esemeny,
  kosar,
}: {
  esemeny: MerokodEsemeny | null
  kosar: string
}) {
  useEffect(() => {
    const figyel = (e: MouseEvent) => {
      const link =
        e.target instanceof Element
          ? e.target.closest<HTMLAnchorElement>("a[href]")
          : null
      if (link && lapSzegmens(link.pathname) === "checkout")
        penztarKezdete(esemeny, kosar)
    }
    document.addEventListener("click", figyel, true)
    return () => document.removeEventListener("click", figyel, true)
  }, [esemeny, kosar])
  return null
}

/** purchase: on the confirmation page; the sender itself sends one order's purchase once per browser. */
export function MerokodVasarlas({
  esemeny,
}: {
  esemeny: MerokodEsemeny | null
}) {
  const k = kulcs(esemeny)
  useEffect(() => {
    if (esemeny) merokodEsemeny(esemeny)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k])
  return null
}
