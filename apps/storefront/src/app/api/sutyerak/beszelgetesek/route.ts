import { NextResponse, type NextRequest } from "next/server"

import { hatterHivas } from "@lib/sutyerak/hatter"
import type { SutyerakBeszelgetes } from "@lib/sutyerak/szerzodes"

/** A BELEPETT VEVO KORABBI BESZELGETESEI (kartya 99a83bee, 7. allapot), a legfrissebb elol. Vendegnek es hibanal ures lista: az ablak ilyenkor a rendes nyitot mutatja. */
export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const valasz = await hatterHivas<{
    conversations?: { id: string; title: string; last_at: string }[]
  }>(request, { ut: "/store/customers/me/sutyerak", method: "GET" })
  const beszelgetesek: SutyerakBeszelgetes[] = (
    (valasz.ok && valasz.adat?.conversations) ||
    []
  ).map(({ id, title, last_at }) => ({ id, cim: title, mikor: last_at }))
  return NextResponse.json(
    { beszelgetesek },
    { headers: { "Cache-Control": "no-store" } },
  )
}
