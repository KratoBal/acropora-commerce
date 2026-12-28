"use server"

import { megosztottKorlat } from "@lib/data/megosztott-korlat"
import { sdk } from "@lib/config"
import {
  engedelyezett,
  latogatoKulcs,
  MPL_PONT_KORLAT,
} from "@lib/util/vendeg-korlat"
import { headers } from "next/headers"
import { translator } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import type {
  CsomagpontKereses,
  FoxpostCsomagpont,
  GlsPontMod,
  MplPontMod,
} from "@lib/util/csomagpont"
import {
  type GlsPont,
  glsJellemzok,
  glsNyitvatartas,
  glsTelitettsegAllapot,
  glsTipusFelirat,
  glsTipusLogo,
} from "@lib/util/gls"

type Valasz =
  | { available: true; pickup_points: FoxpostCsomagpont[]; count: number }
  | { available: false; reason: string }

const NINCS: CsomagpontKereses = { elerheto: false, pontok: [], talalat: 0 }
/** A kereses a korlatba utkozott: a valaszto ezt mondja ki, nem betoltesi hibat. */
const TUL_SOK: CsomagpontKereses = { ...NINCS, tulSok: true }

/**
 * FOXPOST-CSOMAGPONT KERESES (P4-1): iranyitoszam-eleje, vagy a nev, a varos es
 * a cim szavai. Ures keresesre nem kerdez: a teljes lista kb. 5000 pont.
 * Hiba vagy nem beallitott Foxpost eseten `elerheto: false`, hogy a penztar a
 * Foxpostot ne kinalja.
 */
export async function searchFoxpostPickupPoints(
  kereses: string,
  limit = 20,
): Promise<CsomagpontKereses> {
  const q = kereses.trim()
  if (!q) return NINCS

  return sdk.client
    .fetch<Valasz>(`/store/foxpost/pickup-points`, {
      method: "GET",
      query: { q, limit },
      cache: "no-store",
    })
    .then((valasz) =>
      valasz.available
        ? {
            elerheto: true,
            pontok: valasz.pickup_points.map(
              ({
                id,
                name,
                address,
                zip,
                city,
                variant,
                payment_options,
                services,
                icon_url,
                findme,
              }) => ({
                id,
                name,
                address,
                zip,
                city,
                variant,
                payment_options,
                services,
                icon_url,
                findme,
              }),
            ),
            talalat: valasz.count,
          }
        : NINCS,
    )
    .catch(() => NINCS)
}

/**
 * MELYIK SZALLITASI MOD A FOXPOST, es valaszthato-e most (`GET /store/foxpost`).
 * A szerep-tabla a hatterben el; hiba eseten `null`, es a penztar ugy mukodik,
 * mint eddig (a Foxpost-mod ilyenkor pont nelkul, a hatter elutasitasaval).
 */
export async function retrieveFoxpostOption(): Promise<{
  option_id: string | null
  available: boolean
} | null> {
  return sdk.client
    .fetch<{ option_id: string | null; available: boolean }>(`/store/foxpost`, {
      method: "GET",
      cache: "no-store",
    })
    .catch(() => null)
}

type GlsValasz =
  | {
      available: true
      pickup_points: GlsPont[]
      count: number
    }
  | { available: false; reason: string }

/**
 * GLS-CSOMAGPONT KERESES (P4), a Foxposteval azonos alakban, hogy a ket
 * valaszto egyforma legyen. A szallitasi modot is atadja: a nehezarus mod a
 * hatter szerint csak csomagboltot kinal, nem a bongeszo dont.
 */
export async function searchGlsPickupPoints(
  kereses: string,
  optionId: string,
  limit = 20,
  /** A lap nyelve: a nyitvatartás, a jellemzők és a figyelmeztetés mondata ezen jön vissza. */
  locale: Locale = "hu",
  /**
   * A kosar (a82ed229): ha egy tetele nem fer automataba, a hatter csak
   * csomagboltot ad. Nelkule is valaszol, csak a kesobb elutasitott pontokkal.
   */
  cartId?: string | null,
): Promise<CsomagpontKereses> {
  const t = translator(locale)
  const q = kereses.trim()
  if (!q) return NINCS

  return sdk.client
    .fetch<GlsValasz>(`/store/gls/pickup-points`, {
      method: "GET",
      // az uzemen kivuli pont is jojjon: a lista letiltva mutatja (a prompt 6. pontja)
      query: {
        q,
        option_id: optionId,
        limit,
        include_unavailable: "true",
        ...(cartId ? { cart_id: cartId } : {}),
      },
      cache: "no-store",
    })
    .then((valasz) =>
      valasz.available
        ? {
            elerheto: true,
            pontok: valasz.pickup_points.map((pont) => {
              const allapot = glsTelitettsegAllapot(pont.locker_saturation, t)
              return {
                id: pont.id,
                name: pont.name,
                // A Foxpost cime iranyitoszammal kezdodik; a GLS-e is igy latszik.
                address: `${pont.zip} ${pont.city}, ${pont.address}`,
                zip: pont.zip,
                city: pont.city,
                variant: glsTipusFelirat(pont.type),
                tipus_logo: glsTipusLogo(pont.type),
                reszletek: [
                  glsNyitvatartas(pont.hours, t),
                  ...glsJellemzok(pont, t),
                ]
                  .filter(Boolean)
                  .join(" · "),
                nem_valaszthato: !allapot.valaszthato,
                figyelmeztetes: allapot.figyelmeztetes,
              }
            }),
            talalat: valasz.count,
          }
        : NINCS,
    )
    .catch(() => NINCS)
}

/** A GLS csomagpontos szallitasi modok (`GET /store/gls`); hibanal ures. */
export async function retrieveGlsOptions(): Promise<GlsPontMod[]> {
  return (await retrieveGlsModok()).pont
}

/**
 * A GLS MODJAI EGYBEN (`GET /store/gls`): a csomagpontosak es a hazhoz
 * szallitok, mindegyik a nehezaru-jelzovel. A penztar ebbol tudja, melyik
 * sorhoz melyik GLS-logo es leiras tartozik (a prompt 2. pontja).
 */
export async function retrieveGlsModok(): Promise<{
  pont: GlsPontMod[]
  haz: GlsPontMod[]
}> {
  return sdk.client
    .fetch<{ options?: GlsPontMod[]; home_options?: GlsPontMod[] }>(
      `/store/gls`,
      { method: "GET", cache: "no-store" },
    )
    .then((valasz) => ({
      pont: valasz.options ?? [],
      haz: valasz.home_options ?? [],
    }))
    .catch(() => ({ pont: [], haz: [] }))
}

type MplPont = {
  id: string
  kind: "postapont" | "locker"
  name: string
  zip: string
  city: string
  address: string
}

type MplValasz =
  | { available: true; pickup_points: MplPont[]; count: number }
  | { available: false; reason: string }

/**
 * MPL-PONT KERESES (0588e52b), a GLS-evel azonos alakban. A mod donti el, Postapontot vagy automatat keres: a bongeszo
 * nem kuld fajtat. Packli-fiok nelkul vagy hibanal `elerheto: false`, es a valaszto a betoltesi hiba mondatat mutatja.
 */
const mplKorlat = megosztottKorlat("mpl-pont", MPL_PONT_KORLAT)

export async function searchMplPickupPoints(
  kereses: string,
  optionId: string,
  limit = 20,
): Promise<CsomagpontKereses> {
  const q = kereses.trim()
  if (!q) return NINCS
  // latogatonkent (0588e52b): a bolt a kirakat cimet latja, a latogatot csak a kirakat ismeri
  if (!(await engedelyezett(mplKorlat, latogatoKulcs(await headers()))))
    return TUL_SOK
  return (
    sdk.client
      .fetch<MplValasz>(`/store/mpl/pickup-points`, {
        method: "GET",
        query: { q, option_id: optionId, limit },
        cache: "no-store",
      })
      .then((valasz) =>
        valasz.available
          ? {
              elerheto: true,
              pontok: valasz.pickup_points.map((pont) => ({
                id: pont.id,
                name: pont.name,
                address: `${pont.zip} ${pont.city}, ${pont.address}`,
                zip: pont.zip,
                city: pont.city,
              })),
              talalat: valasz.count,
            }
          : NINCS,
      )
      // 429: a hatter Posta-kerete telt be (mindenkire kozos)
      .catch((hiba: { status?: number }) =>
        hiba?.status === 429 ? TUL_SOK : NINCS,
      )
  )
}

/**
 * AZ MPL MODJAI (`GET /store/mpl`): a pontosak a fajtajukkal, es a hazhoz szallito. Csak a bekotott modok jonnek;
 * hibanal ures, es a penztar az MPL modokat a bolt neveivel, valaszto nelkul mutatja (a hatter pont nelkul elutasit).
 */
export async function retrieveMplModok(): Promise<{
  pont: MplPontMod[]
  haz: { option_id: string }[]
}> {
  return sdk.client
    .fetch<{ options?: MplPontMod[]; home_options?: { option_id: string }[] }>(
      `/store/mpl`,
      { method: "GET", cache: "no-store" },
    )
    .then((valasz) => ({
      pont: valasz.options ?? [],
      haz: valasz.home_options ?? [],
    }))
    .catch(() => ({ pont: [], haz: [] }))
}
