import { NextRequest, NextResponse } from "next/server"

import { googleBefejezesLepessel } from "@lib/data/google-befejezes"
import { VISSZA_SUTI, visszaKulcsE } from "@lib/util/belepes-vissza"
import { GOOGLE_LEPESEK, googleKozegE } from "@lib/util/google-login"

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
  const { kimenet, lepes, allapot, kod } = await googleBefejezesLepessel(
    countryCode,
    req.nextUrl.searchParams,
  )
  // a hibánál a bukott LÉPÉS NEVE is a címben (acrobot 75404): a kirakat naplóját a flotta nem látja, Balázst pedig nem küldjük naplót olvasni;
  // a név a zárt listából jön (titok és backend-állapotkód nélkül), és csak `hiba` kimenetnél áll ott
  const lepesCim =
    kimenet === "hiba" && lepes && GOOGLE_LEPESEK.includes(lepes)
      ? `&lepes=${lepes}`
      : ""
  // a backend lépéseinél a HTTP állapotkód és a hibakód is a címben (Balázs 17:38 UTC valódi próbája: a `complete` bukott, a kirakat naplóját a flotta nem látja): a számot és a
  // betű-alsóvonás kódot a feldolgozás már szűrte, a címbe csak ez kerül
  const reszlet =
    lepesCim &&
    lepes &&
    ["kod-csere", "complete", "token-frissites"].includes(lepes)
      ? `${typeof allapot === "number" ? `&allapot=${allapot}` : ""}${kod && /^[a-z_]{1,60}$/.test(kod) ? `&kod=${kod}` : ""}`
      : ""
  // RELATÍV `Location`, szándékosan (a `payment-return` a9813f18 mintájára; Balázs, 2026-12-16 16:27 UTC: a belépés után a vevő a
  // `https://localhost:8000/hu/account?google=hiba` címre került): a fordított proxy mögött a `req.nextUrl.origin` a konténer saját
  // címe, ezért az abszolút átirányítás oda vitt. A relatív cím azon a gazdán marad, ahonnan a vevő jött. A `NextResponse.redirect`
  // abszolút címet kér, ezért sima válasz; a 303 a Google-visszahívás (GET) után a belépő oldalt GET-tel nyitja.
  // ahonnan a vevő indult (kártya 125456f5): a Google visszahívási címe rögzített, ezért sütiben jön, és itt kerül a címbe
  const vissza = req.cookies.get(VISSZA_SUTI)?.value
  const visszaCim = visszaKulcsE(vissza) ? `&vissza=${vissza}` : ""
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: `/${countryCode}/account?google=${kimenet}${lepesCim}${reszlet}${visszaCim}`,
      // egyszer használt: a következő belépés nem örökli
      ...(vissza ? { "Set-Cookie": `${VISSZA_SUTI}=; Path=/; Max-Age=0` } : {}),
    },
  })
}
