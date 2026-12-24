import { NextResponse, type NextRequest } from "next/server"

import { hatterHivas } from "@lib/sutyerak/hatter"
import type { SutyerakUzenet } from "@lib/sutyerak/szerzodes"

/** EGY KORABBI BESZELGETES UZENETEI, ahogy az ablak tarolja oket: innen folytathato. Mase, vagy ami nincs: 404. */
export const dynamic = "force-dynamic"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const valasz = await hatterHivas<{
    turns?: { question: string; answer: string }[]
  }>(request, {
    ut: `/store/customers/me/sutyerak/${encodeURIComponent(id)}`,
    method: "GET",
  })
  if (!valasz.ok)
    return new NextResponse(null, {
      status: valasz.allapot === 404 || valasz.allapot === 401 ? 404 : 502,
    })
  const uzenetek = (valasz.adat?.turns ?? []).flatMap<SutyerakUzenet>(
    ({ question, answer }) => [
      { ki: "vevo", szoveg: question },
      { ki: "sutyerak", szoveg: answer },
    ],
  )
  return NextResponse.json(
    { uzenetek },
    { headers: { "Cache-Control": "no-store" } },
  )
}
