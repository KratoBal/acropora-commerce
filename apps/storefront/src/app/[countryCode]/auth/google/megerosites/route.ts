import { NextRequest, NextResponse } from "next/server"

import { googleMegerosites } from "@lib/data/google-befejezes"
import { googleKozegE } from "@lib/util/google-login"

/** A MEGEROSITO LEVEL LINKJE (card 28d69de0, 2. szelet): `/{szegmens}/auth/google/megerosites?token=`. A token a hitelesito; az eredmeny a belepo oldal `?google=` jelzese. */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ countryCode: string }> },
) {
  const { countryCode } = await ctx.params
  if (!googleKozegE(countryCode)) return new NextResponse(null, { status: 404 })
  const kimenet = await googleMegerosites(req.nextUrl.searchParams.get("token"))
  return NextResponse.redirect(
    new URL(`/${countryCode}/account?google=${kimenet}`, req.nextUrl.origin),
    303,
  )
}
