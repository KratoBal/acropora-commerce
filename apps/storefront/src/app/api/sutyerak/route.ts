import { NextResponse, type NextRequest } from "next/server"

import { BOLT_CIME, BOLT_KULCS } from "@lib/config"
import { listProducts } from "@lib/data/products"
import {
  keresFejlec,
  SUTYERAK_FEJLEC,
  SUTYERAK_SUTI,
  SUTYERAK_SUTI_MP,
  sutyerakTitok,
  ujVendeg,
  vendegSuti,
  vendegSutibol,
} from "@lib/sutyerak/alairas"
import { termekbolKartya } from "@lib/sutyerak/kartya"
import {
  kerdesOlvas,
  type SutyerakBeallitas,
  type SutyerakKartya,
  type SutyerakValasz,
} from "@lib/sutyerak/szerzodes"
import { azonosEredet } from "@lib/util/azonos-eredet"
import { boltKeres } from "@lib/util/bolt-keres"
import { ELADOTT_LAP_MEZOK } from "@lib/util/eladott-darab"
import { korlatosTorzs } from "@lib/util/korlatos-torzs"
import { latogatoLenyomat } from "@lib/util/latogato-lenyomat"
import { latogatoKulcs } from "@lib/util/vendeg-korlat"

/**
 * SUTYERAK UTJA (kartya 99a83bee): a bongeszo es a bolt hattere kozott. A szerzodes: `lib/sutyerak/szerzodes.ts`. A korlat, a kapcsolo es az AI a hatterben all
 * (`POST /store/sutyerak/questions`); itt az all, amit csak a kirakat tud: ki a vendeg (alairt suti), honnan jon, es mit mond a bolt a termekekrol.
 *
 * A VEVO SZOVEGE NEM KERUL SEHOVA: nincs naplozva es nincs tarolva, hibanal sem.
 */
export const dynamic = "force-dynamic"

/** Husz korabbi uzenet, mind a megengedett hosszon, magyar betukkel: ennel nagyobb torzs nem az ablakbol jon. */
const TORZS_MAX_BAJT = 400 * 1024
/** A hatter 50 masodperc utan adja fel az AI-t, az ablak 60 utan a kerest (`FELAD_MS`). */
const HATTER_HATARIDO_MS = 55_000

const TILOS_TAROLNI = { "Cache-Control": "no-store" }

const hatterHivas = <T>(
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

export async function GET(request: NextRequest) {
  const valasz = await hatterHivas<{ enabled?: unknown; signed_in?: unknown }>(
    request,
    { ut: "/store/sutyerak", method: "GET" },
  )
  const beallitas: SutyerakBeallitas = {
    be: sutyerakTitok() !== null && valasz.ok && valasz.adat?.enabled === true,
    belepve: valasz.ok && valasz.adat?.signed_in === true,
  }
  return NextResponse.json(beallitas, { headers: TILOS_TAROLNI })
}

export async function POST(request: NextRequest) {
  if (!azonosEredet(request)) return new NextResponse(null, { status: 403 })
  const szoveg = await korlatosTorzs(request, TORZS_MAX_BAJT)
  if (szoveg === null) return new NextResponse(null, { status: 413 })
  let nyers: unknown
  try {
    nyers = JSON.parse(szoveg)
  } catch {
    return new NextResponse(null, { status: 400 })
  }
  const kerdes = kerdesOlvas(nyers)
  if (!kerdes) return new NextResponse(null, { status: 400 })

  const titok = sutyerakTitok()
  if (!titok) return felel({ allapot: "kikapcsolva" })

  const regi = vendegSutibol(titok, request.cookies.get(SUTYERAK_SUTI)?.value)
  const vendeg = regi ?? ujVendeg()
  /*
    CIM NELKUL MINDENKI EGY CIM, szandekosan, a `vendeg-korlat.ts` szabalyaval szemben: itt a korlat a koltseget tartja, es ha a proxy nem mondja meg a cimet, egy suti nelkuli
    robotot semmi mas nem fogna meg a kozos napi keretig. Ara: hibas proxynal a vendegek naponta egyutt kapnak egy cimnyi kerdest, a belepett vevoket nem erinti.
  */
  const cim = latogatoLenyomat(latogatoKulcs(request.headers) ?? "ismeretlen")
  const valasz = await hatterHivas<HatterValasz>(request, {
    ut: "/store/sutyerak/questions",
    method: "POST",
    headers: { [SUTYERAK_FEJLEC]: keresFejlec(titok, vendeg, cim) },
    body: {
      message: kerdes.kerdes,
      history: kerdes.elozmeny.map(({ ki, szoveg, termek }) => ({
        role: ki === "vevo" ? "user" : "assistant",
        content: szoveg,
        ...(termek ? { viewing: termek } : {}),
      })),
      ...(kerdes.termek ? { viewing: kerdes.termek } : {}),
    },
  })
  if (!valasz.ok)
    console.error(
      "[sutyerak] a hatter nem fogadta a kerdest:",
      valasz.allapot ?? "nincs valasz",
    )

  const eredmeny = await forditas(valasz.ok ? valasz.adat : null)
  const kesz = felel(eredmeny)
  // csak akkor kap sutit, amikor egy kerdese tenyleg elfogyott
  if (!regi && eredmeny.allapot === "valasz")
    kesz.cookies.set(SUTYERAK_SUTI, vendegSuti(titok, vendeg), {
      maxAge: SUTYERAK_SUTI_MP,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    })
  return kesz
}

const felel = (valasz: SutyerakValasz) =>
  NextResponse.json(valasz, { headers: TILOS_TAROLNI })

type HatterValasz = {
  status?: unknown
  who?: unknown
  answer?: unknown
  colleague?: unknown
  left?: unknown
  product_handles?: unknown
} | null

const KI = {
  guest: "vendeg",
  all_guests: "mindenki",
  customer: "vevo",
  all_customers: "vevok",
} as const

async function forditas(hatter: HatterValasz): Promise<SutyerakValasz> {
  if (hatter?.status === "off") return { allapot: "kikapcsolva" }
  if (hatter?.status === "limit")
    return {
      allapot: "korlat",
      ki: KI[hatter.who as keyof typeof KI] ?? "vendeg",
    }
  if (hatter?.status !== "answer" || typeof hatter.answer !== "string")
    return { allapot: "nem_elerheto" }
  return {
    allapot: "valasz",
    szoveg: hatter.answer,
    kartyak: await kartyak(hatter.product_handles),
    kollega: hatter.colleague === true,
    hatralevo: typeof hatter.left === "number" ? hatter.left : 0,
  }
}

/** A termekek a valasz sorrendjeben. Ha a bolt nem adja oket, a valasz kartya nelkul megy: a kerdes mar elfogyott erte. */
async function kartyak(handlek: unknown): Promise<SutyerakKartya[]> {
  const keresett = Array.isArray(handlek)
    ? handlek.filter((handle): handle is string => typeof handle === "string")
    : []
  if (keresett.length === 0) return []
  try {
    const { response } = await listProducts({
      countryCode: process.env.NEXT_PUBLIC_DEFAULT_REGION || "hu",
      queryParams: {
        handle: keresett,
        limit: keresett.length,
        fields: ELADOTT_LAP_MEZOK,
      },
    })
    return keresett.flatMap((handle) => {
      const termek = response.products.find((p) => p.handle === handle)
      return termek ? [termekbolKartya(termek)] : []
    })
  } catch {
    console.error("[sutyerak] a valasz termekei nem olvashatok")
    return []
  }
}
