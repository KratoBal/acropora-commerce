import type { FizetesAdatok } from "./fizetes-lap"
import {
  UTANVET_ELEJE,
  UTANVET_HELYEK,
  type AtvetelFizetes,
  type UtanvetHely,
} from "./fizetesi-tajekoztato"

/**
 * WHAT THE FIZETES PAGE MAY NAME (barracuda 83722; task commerce-vevoi-szovegek-nyitas). The rows already followed the shop; the cash-on-delivery sentence, the shared
 * GLS name and the search description were typed in and went on naming a carrier switched off in the Admin. Everything here only LEAVES OUT: no wording is new.
 */

/** Is this one option on offer? Without the option list (an older backend, no answer) the role decides alone, as before. */
const opcioKinalva = (adatok: FizetesAdatok | null, opcio: string): boolean =>
  !adatok?.kinaltModok || adatok.kinaltModok.includes(opcio)

/**
 * A MOD CSAK AKKOR LATSZIK, HA A BOLT TENYLEG KINALJA (V1 K1 technikai fele, 2026-12-21, acrobot 77235). A szallitasi modok NEVEI es a leirasok jovahagyott szoveg, ezek begepelve
 * allnak (a kapu: csak jovahagyott nevu mod kerulhet a vevo ele; az MPL csomagautomata ezert nem, amig zarva van). De a mod LETEZESET a bolt dönti el: egy mod akkor latszik, ha a
 * szerepe szerepel az osztaly `/store/shipping-lines` soraiban (a nehez aru a nehez, a tobbi a normal osztalyeban). Igy ha az Admin kikapcsol egy szallitast (pl. a Foxpostot), a
 * Fizetes oldal sem igeri a regit. A bolti atvetel mindig latszik (nincs ara, nincs sora); ha egy osztaly valasza hianyzik (`null`), az o modjai a mai szerint, nev szerint maradnak.
 */
export function modKinalva(
  szerep: AtvetelFizetes["szerep"],
  adatok: FizetesAdatok | null,
): boolean {
  if (szerep === "PICKUP" || !adatok) return true
  const sorok = szerep === "GLS_HEAVY" ? adatok.nehez : adatok.normal
  return sorok == null || sorok.some((s) => s.role === szerep)
}

/** The row's name: one role can stand for two options (the GLS courier and the GLS point); with only one of them on offer the row carries that one's own name. */
export function modNeve(
  mod: AtvetelFizetes,
  adatok: FizetesAdatok | null,
): string {
  const kinalt = (mod.opciok ?? []).filter((o) => opcioKinalva(adatok, o.kod))
  return kinalt.length === 1 ? kinalt[0].nev : mod.nev
}

/** Where the customer can really pay on delivery now: the option is on offer AND the rule table gives its role cash on delivery (an unread table refuses nothing). */
export const utanvetHelyek = (adatok: FizetesAdatok | null): UtanvetHely[] =>
  UTANVET_HELYEK.filter((hely) =>
    hely.opciok.some(
      ({ kod, szerep }) =>
        modKinalva(szerep, adatok) &&
        opcioKinalva(adatok, kod) &&
        (!adatok?.fizetes || (adatok.fizetes[szerep] ?? []).includes("COD")),
    ),
  )

/** The approved cash-on-delivery sentence, without the places that are not on offer. */
export function utanvetLeiras(adatok: FizetesAdatok | null): string {
  const helyek = utanvetHelyek(adatok)
  const helyek_ = (fizet: UtanvetHely["fizet"]) =>
    helyek.filter((h) => h.fizet === fizet).map((h) => h.hol)
  const futar = helyek_("mindketto")
  const csakKartya = helyek_("kartya")
  const pontfuggo = helyek_("pontfuggo")
  const reszek = [
    futar.length ? `${futar.join(", ")} bankkártyával vagy készpénzzel` : null,
    csakKartya.length ? `${csakKartya.join(", ")} bankkártyával` : null,
  ].filter(Boolean)
  // last, because of the clause it carries
  if (pontfuggo.length)
    reszek.push(
      `${pontfuggo.join(", ")}${reszek.length ? " pedig" : ""} készpénzzel vagy bankkártyával, attól függően, hogy a választott pont melyiket fogadja el`,
    )
  return reszek.length
    ? `${UTANVET_ELEJE}: ${reszek.join(", ")}.`
    : `${UTANVET_ELEJE}.`
}

/** The page's search description, by the same places. */
export function fizetesMetaLeiras(adatok: FizetesAdatok | null): string {
  const helyek = utanvetHelyek(adatok).map((h) => h.roviden)
  const utanvet = helyek.length
    ? `, utánvét ${[helyek.slice(0, -1).join(", "), helyek.at(-1)].filter(Boolean).join(" vagy ")},`
    : ""
  return `Fizetési módok az Acropora webshopban: bankkártya online${utanvet} és fizetés az üzletben személyes átvételkor.`
}
