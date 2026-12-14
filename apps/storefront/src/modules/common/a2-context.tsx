"use client"

import { createContext, useContext } from "react"

/**
 * AZ A v2 MEGJELENES JELZOJE A KLIENS-KOMPONENSEKNEK. A szerver-komponens a kapcsolot futasidoben olvassa (`a2Aktiv(process.env)`), a kliens-komponens nem fer hozza a szerver kornyezetehez: a gyoker-elrendezes egy
 * ertekkent adja at (`A2Provider`), a kliens-komponens `useA2()`-vel olvassa. Provider nelkul (teszt, regi hivo): hamis, tehat a regi megjelenes.
 */
const A2Kontextus = createContext(false)

export function A2Provider({
  ertek,
  children,
}: {
  ertek: boolean
  children: React.ReactNode
}) {
  return <A2Kontextus.Provider value={ertek}>{children}</A2Kontextus.Provider>
}

export const useA2 = (): boolean => useContext(A2Kontextus)
