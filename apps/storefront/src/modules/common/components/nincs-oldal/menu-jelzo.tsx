"use client"

import { useEffect } from "react"

import { menuPontjai, type MenuPontHivatkozas } from "@lib/util/menu-tar"

/** The header hands its menu points to the page below it. Draws nothing. */
export function MenuPontJelzo({ pontok }: { pontok: MenuPontHivatkozas[] }) {
  useEffect(() => {
    menuPontjai.legyen(pontok)
  }, [pontok])
  return null
}
