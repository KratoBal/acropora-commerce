"use client"

import { usePathname } from "next/navigation"
import { useLayoutEffect } from "react"

import { ujDokumentumKell } from "@lib/util/kulso-szkript"
import { ujratolt } from "@lib/util/teljes-navigacio"

/**
 * A ZART LAP UJ DOKUMENTUMBAN NYILIK (`lib/util/kulso-szkript.ts`). A bolt linkjei eleve igy viszik oda a vevot (`szandek-link`); ez a tobbi ut
 * (a szerver atiranyitasa, a bongeszo vissza gombja): ha a lap ugy jelent meg, hogy a dokumentumban mar fut kulso szkript, ujratoltjuk. Az uj
 * dokumentumban ezen a lapon semmi nem tolti be, tehat egyszer tortenik.
 */
export default function KulsoSzkriptHatar() {
  const utvonal = usePathname() ?? ""
  useLayoutEffect(() => {
    if (ujDokumentumKell(utvonal)) ujratolt()
  }, [utvonal])
  return null
}
