import type { NextRequest } from "next/server"

import { BOLT_CIME, BOLT_KULCS } from "@lib/config"
import { boltKeres } from "@lib/util/bolt-keres"

/** A hatter 50 masodperc utan adja fel az AI-t, az ablak 60 utan a kerest (`FELAD_MS`). */
const HATTER_HATARIDO_MS = 55_000

/** Sutyerak utvonalainak egy hivasa a bolt hatterehez, a belepett vevo neveben, ha van. Csak szerveren. */
export const hatterHivas = <T>(
  request: NextRequest,
  keres: {
    ut: string
    method: "GET" | "POST"
    headers?: Record<string, string>
    body?: unknown
  },
) => {
  const token = request.cookies.get("_medusa_jwt")?.value
  return boltKeres<T>(
    {
      boltCime: BOLT_CIME,
      kulcs: BOLT_KULCS,
      ...keres,
      headers: {
        ...keres.headers,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    },
    (cim, init) =>
      fetch(cim, { ...init, signal: AbortSignal.timeout(HATTER_HATARIDO_MS) }),
  )
}
