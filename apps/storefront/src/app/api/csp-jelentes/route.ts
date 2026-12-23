import { NextResponse, type NextRequest } from "next/server"

import {
  CSP_MAX_BAJT,
  cspKeret,
  cspOsszesito,
  cspSzamol,
  ervenyesCspJelentes,
} from "@lib/util/csp-jelentes"
import { korlatosTorzs } from "@lib/util/korlatos-torzs"

/**
 * A CSP-JELENTESEK FOGADASA (barracuda eles elotti lista 4.2). A bongeszo a `Content-Security-Policy-Report-Only` sertesenel ide kuldi a jelentest (`report-uri`
 * es `report-to`), a kirakat egy JSON sort ir a naplojaba (`{"csp":1,...}`), amibol a kikenyszeritett szabaly elott latszik, mit tiltana. A mezok es a vedelem a
 * RUM-vegpont (`app/api/rum/route.ts`) elve szerint: a torzs legfeljebb `CSP_MAX_BAJT` bajt (413), csak ismert alak (400), URL, suti, IP nem kerul a sorba.
 * A keresszam-korlat a proxy dolga. `/api` alatt all, tehat a middleware orszagkod-atiranyitasa nem er hozza.
 */
export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  const hossz = Number(request.headers.get("content-length") ?? "0")
  if (hossz > CSP_MAX_BAJT) return new NextResponse(null, { status: 413 })

  const szoveg = await korlatosTorzs(request, CSP_MAX_BAJT)
  if (szoveg === null) return new NextResponse(null, { status: 413 })

  let nyers: unknown
  try {
    nyers = JSON.parse(szoveg)
  } catch {
    return new NextResponse(null, { status: 400 })
  }
  const sorok = ervenyesCspJelentes(nyers)
  if (sorok.length === 0) return new NextResponse(null, { status: 400 })

  // a naplo-keret: percenkent legfeljebb CSP_PERCENKENT sor, fole csendben eldobva (204), hogy a nyilvanos vegpont ne toltse a naplot
  for (const s of sorok) {
    const naplozva = cspKeret()
    if (naplozva) console.log(JSON.stringify({ csp: 1, ...s }))
    cspSzamol(s, naplozva)
  }
  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  })
}

/** How many reports came in since the instance started (counts only, see `cspOsszesito`). In this file, because the counts are this module's own state. */
export async function GET() {
  return NextResponse.json(cspOsszesito(), {
    headers: { "Cache-Control": "no-store" },
  })
}
