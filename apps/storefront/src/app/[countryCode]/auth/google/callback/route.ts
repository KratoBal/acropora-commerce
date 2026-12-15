import { NextRequest, NextResponse } from "next/server"

import { googleBefejezes } from "@lib/data/google-befejezes"
import { googleKozegE } from "@lib/util/google-login"

/**
 * A GOOGLE VISSZAHIVASA (card 28d69de0, 2. szelet): `/{szegmens}/auth/google/callback?code&state`. A munka a `googleBefejezes`-ben; a vegen a belepo oldalra iranyit, a kimenettel (`?google=`). Csak a `hu` es az `en-hu` szegmens (a Google
 * kliensben felvett visszahivasi cimek); masra 404.
 */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ countryCode: string }> },
) {
  const { countryCode } = await ctx.params
  if (!googleKozegE(countryCode)) return new NextResponse(null, { status: 404 })
  const kimenet = await googleBefejezes(countryCode, req.nextUrl.searchParams)
  return NextResponse.redirect(
    new URL(`/${countryCode}/account?google=${kimenet}`, req.nextUrl.origin),
    303,
  )
}
