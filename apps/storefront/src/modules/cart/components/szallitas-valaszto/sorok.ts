import type { ProductShippingLine } from "@lib/data/product-shipping"
import type { Translate } from "@lib/i18n/dictionary"
import { CEG, boltiNyitva } from "@lib/ceg"
import { szallitasiSor } from "@lib/util/gls"
import { convertToLocale } from "@lib/util/money"
import { ingyenesSzerepek } from "@lib/util/szallitas-haladas"

import {
  atvetelSorok,
  szallitasiSzerep,
  type SzallitasiOpcioBemenet,
  type SzallitasiOsztaly,
} from "../atvetel-fizetes/atvetel-sorok"

/** Egy sor a kosar szallitasi mod valasztojaban: kesz szovegek (a kliens-komponens nem fordit), a jobb oldali jelzes: ingyenes, fix ar, vagy semmi (a "cim utan" az alsorban all). */
export type ValasztoSor = {
  azonosito: string
  nev: string
  alsor: string
  /** egy MASODIK alsor (a bolti atvetel nyitvatartasa kulon sorban: telefonon a cim es a nyitvatartas kozepen ne torjon, Picasso 73288) */
  alsor2?: string
  /** a jobb oldal: "ingyenes" (zold), egy fix ar szovege, vagy `null` */
  jobb: { tipus: "ingyenes" | "ar"; szoveg: string } | null
  /** a bolti atvetel (a "Szallitas" sor ezt "Ingyenes"-nek mondja) */
  bolti: boolean
  /** a sor bruttó dija forintban (0: ingyenes), vagy `null`, ha a dij ismeretlen (az osszegzes ezzel szamol, `kosar-modvaltas-osszeg`) */
  dij: number | null
}

/**
 * A KOSAR SZALLITASI MOD VALASZTOJANAK SORAI (Picasso kosar.html, acrobot 73256 "(A)": elovalasztas, a fix arak vagy az elert ingyenes hatar, a tobbinel a penztarban latszik az ar). A sorok a bolt VALASZABOL jonnek (`atvetelSorok`),
 * a szovegek Korall kosar-szallitas-szovegek-2026-12-15 szerint: a bolti atvetel "Ingyenes · cim · nyitvatartas" (elo allatnal "csak a boltban adunk at"), a Foxpost/GLS alsora a bolt hatarabol ("{hatar}-tol ingyenes; a dijat a cim
 * megadasa utan mutatjuk"), fix dijnal "{dij}, {hatar}-tol ingyenes". Amit a bolt nem mondott (nincs hatar), azt nem allitjuk.
 */
export function szallitasValasztoSorok({
  opciok,
  osztaly,
  ingyenes,
  t,
  locale,
  penznem,
}: {
  opciok: readonly SzallitasiOpcioBemenet[] | null | undefined
  osztaly: SzallitasiOsztaly | null | undefined
  ingyenes: {
    sorok: readonly ProductShippingLine[] | null
    arukOsszege: number | null
  } | null
  t: Translate
  locale: "hu" | "en"
  penznem: string
}): ValasztoSor[] {
  const sorok = atvetelSorok(opciok, osztaly)
  // a kosarban csak elo allat van (a bolt egyetlen, bolti opciot ad): a bolti atvetel alsora ezt mondja ki
  const csakBolti = sorok.length > 0 && sorok.every((s) => s.bolti)
  const elert = ingyenes
    ? ingyenesSzerepek(ingyenes.sorok, ingyenes.arukOsszege)
    : new Set<ProductShippingLine["role"]>()
  const penz = (amount: number) =>
    convertToLocale({
      amount,
      currency_code: penznem,
      maximumFractionDigits: 0,
    })
  return sorok.map((sor): ValasztoSor => {
    const nev = sor.bolti
      ? t("checkoutShipping.storePickup")
      : sor.fajta === "foxpost"
        ? t("cartPage.atvetelFoxpost")
        : sor.fajta
          ? szallitasiSor(sor.fajta, t).nev
          : sor.nev
    if (sor.bolti) {
      return {
        azonosito: sor.azonosito,
        nev,
        // az alsor NEM ismeri meg a jobb oldalon allo "Ingyenes"-t (Korall 73301, Picasso 73302): csak a cim, elo allatnal elotte a "csak a boltban adjuk at" mondat
        alsor: csakBolti
          ? t("cartPage.shipPickupLiveSub", { where: CEG.cim })
          : CEG.cim,
        alsor2: boltiNyitva(locale),
        jobb: { tipus: "ingyenes", szoveg: t("cartPage.atvetelIngyenes") },
        bolti: true,
        dij: 0,
      }
    }
    const szerep = szallitasiSzerep(sor.fajta)
    const hatar =
      szerep && ingyenes?.sorok
        ? (ingyenes.sorok.find((s) => s.role === szerep)?.free_from_huf ?? null)
        : null
    const nehez = szerep === "GLS_NORMAL"
    /*
      A SZAMOLT AR IS ISMERT CIM NELKUL (Balazs 2026-12-17 07:45, acrobot 75787: "miert nem irunk ki arat a GLS-nel? nincs savos arazasunk"): a bolt dija a szerep es az aruk osszege szerint
      all (`calculateShippingPrice`: szerep, aruk osszege, beallitasok; cimet nem olvas), a bolt `/store/shipping-lines` valasza pedig ugyanezt a szerep-dijat adja. Ha az opcio szamolt es a
      szerephez van dij, azt fix arnak vesszuk; ha nincs (ismeretlen szerep, a valasz hianya), marad a "cim utan".
    */
    const szerepDij =
      szerep && ingyenes?.sorok
        ? (ingyenes.sorok.find((s) => s.role === szerep)?.amount_huf ?? null)
        : null
    // az elert hatarnal a dij 0: ott marad a hatar-sor (nem mutatunk dijat, amit a vevo nem fizet)
    const ar: typeof sor.ar =
      sor.ar.tipus === "cim-utan" &&
      szerepDij !== null &&
      !(szerep !== null && elert.has(szerep))
        ? { tipus: "fix", osszeg: szerepDij }
        : sor.ar
    const ingyenesElert =
      (ar.tipus === "fix" && ar.osszeg === 0) ||
      (szerep !== null && elert.has(szerep))
    if (ar.tipus === "fix" && ar.osszeg > 0) {
      return {
        azonosito: sor.azonosito,
        nev,
        alsor:
          hatar !== null && hatar > 0
            ? t(
                nehez
                  ? "cartPage.shipFixFromHeavySub"
                  : "cartPage.shipFixFromSub",
                {
                  fee: penz(ar.osszeg),
                  limit: penz(hatar),
                },
              )
            : penz(ar.osszeg),
        jobb: ingyenesElert
          ? { tipus: "ingyenes", szoveg: t("cartPage.atvetelIngyenes") }
          : { tipus: "ar", szoveg: penz(ar.osszeg) },
        bolti: false,
        dij: ingyenesElert ? 0 : ar.osszeg,
      }
    }
    return {
      azonosito: sor.azonosito,
      nev,
      /*
        HA A KOSAR MAR ELERTE A HATART, a dij NEM a cimtol fugg (0 Ft): az alsor nem mondhatja, hogy "a dijat a cim megadasa utan mutatjuk" (Balazs 2026-12-14: "holott ennel a kosarnal tudjuk, hogy 0 Ft"); csak a hatart nevezi meg.
      */
      alsor:
        hatar !== null && hatar > 0
          ? t(
              ingyenesElert
                ? nehez
                  ? "cartPage.shipReachedHeavySub"
                  : "cartPage.shipReachedSub"
                : nehez
                  ? "cartPage.shipFromAddressHeavySub"
                  : "cartPage.shipFromAddressSub",
              { limit: penz(hatar) },
            )
          : ingyenesElert
            ? ""
            : t("cartPage.shipAddressSub"),
      jobb: ingyenesElert
        ? { tipus: "ingyenes", szoveg: t("cartPage.atvetelIngyenes") }
        : null,
      bolti: false,
      dij: ingyenesElert ? 0 : null,
    }
  })
}
