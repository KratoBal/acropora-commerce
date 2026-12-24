"use client"

import { useEffect } from "react"

import { nezettTermek } from "@lib/sutyerak/allapot"

/** The product page tells the chat which product is open, and takes it back when the page is left. Draws nothing. */
export function NezettTermekJelzo({
  nev,
  handle,
}: {
  nev: string
  handle: string
}) {
  useEffect(() => {
    const termek = { nev, handle }
    nezettTermek.legyen(termek)
    return () => {
      // the next product page may already have written its own
      if (nezettTermek.most() === termek) nezettTermek.legyen(null)
    }
  }, [nev, handle])
  return null
}
