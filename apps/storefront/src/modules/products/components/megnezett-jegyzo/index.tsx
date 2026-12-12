"use client"

import { useEffect } from "react"

import { megnezettFelvesz } from "@lib/util/megnezett"

/**
 * A TERMEKLAP JEGYZI A MEGNEZETT TERMEKET (A v2 "Mert ezt nezted" sora). Nem rajzol semmit; a bongeszo `localStorage`-aba ir, a kosarhoz, fiokhoz vagy szerverhez nem nyul.
 */
export default function MegnezettJegyzo({
  handle,
  title,
}: {
  handle: string
  title: string
}) {
  useEffect(() => {
    try {
      megnezettFelvesz(window.localStorage, { handle, title })
    } catch {
      // a tarolo nem elerheto: nincs elozmeny
    }
  }, [handle, title])
  return null
}
