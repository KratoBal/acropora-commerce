"use client"

import { useEffect } from "react"

import {
  merokodEsemeny,
  type MerokodEsemeny,
} from "@lib/util/merokod-esemenyek"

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

/** begin_checkout: once per cart and browser session (the steps of the checkout are one beginning, and a return to the page is not another). */
export function MerokodPenztar({
  esemeny,
  kosar,
}: {
  esemeny: MerokodEsemeny | null
  kosar: string
}) {
  useEffect(() => {
    if (!esemeny || !kosar) return
    let lista: string[] = []
    try {
      const regi = JSON.parse(
        window.sessionStorage.getItem(PENZTAR_KULCS) ?? "[]",
      )
      lista = Array.isArray(regi) ? regi : []
      if (lista.includes(kosar)) return
      window.sessionStorage.setItem(
        PENZTAR_KULCS,
        JSON.stringify([...lista, kosar].slice(-20)),
      )
    } catch {
      // no session storage: one event per mount is still the most the page can do
    }
    merokodEsemeny(esemeny)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kosar])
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
