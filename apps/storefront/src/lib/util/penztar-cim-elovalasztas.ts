import type { HttpTypes } from "@medusajs/types"

/**
 * A PENZTAR CIM-URLAPJA A BELEPETT VEVO MENTETT CIMEVEL INDUL (Balazs 2026-12-17 08:58/10:00 "meg mindig gipsz jakab van", acrobot 75929). A Medusa kosara megorzi a cimet, amit valaki egyszer belerakott (egy
 * korabbi teszt, egy mintanev), es a penztar ezt a KOSAR-cimet vette elobbre a vevo mentett cimenel, ezert egy regi mintanev tulelt minden belepest. A dontes (acrobot): belepett vevonel a penztar a MENTETT
 * ALAPERTELMEZETT cimet toltse elo (szallitasi es szamlazasi kulon); a kosar regi cime csak akkor marad, ha a vevo EBBEN a penztar-menetben szerkesztette (kuldte be a cimlepest: `mentCimSzerkeszteset`).
 * Vendegnel (nincs fiok) a kosar cime marad. A mentett cim neve lehet ures (a kulon szamlazasi cim sokszor az): akkor az urlap a fiok nevet tolti, mint eddig.
 */
export const PENZTAR_CIM_SZERKESZTVE_KULCS = "acropora.penztar.cim.szerkesztve"

type Tarolo = Pick<Storage, "getItem" | "setItem" | "removeItem">

/** Tiltott bongeszo-tarolo: a munkamenet memoriaja (oldal-ujratoltesig); utana a mentett cim jon vissza, ami a biztonsagos irany. */
const memoria = new Set<string>()
export const torolCimSzerkesztesMemoriat = (): void => memoria.clear()

export function mentCimSzerkeszteset(tarolo: Tarolo, kosarId: string): void {
  try {
    tarolo.setItem(
      PENZTAR_CIM_SZERKESZTVE_KULCS,
      JSON.stringify({ kosar: kosarId }),
    )
  } catch {
    memoria.add(kosarId)
  }
}

/** Egy sikertelen beküldés nem szerkesztés: a jelölés visszaáll (a korábbi jelölés, ha volt, megmarad). */
export function torolCimSzerkeszteset(tarolo: Tarolo, kosarId: string): void {
  try {
    const nyers = tarolo.getItem(PENZTAR_CIM_SZERKESZTVE_KULCS)
    if (nyers && (JSON.parse(nyers) as { kosar?: unknown }).kosar === kosarId)
      tarolo.removeItem(PENZTAR_CIM_SZERKESZTVE_KULCS)
  } catch {
    // tiltott tarolo: a memoria dont
  }
  memoria.delete(kosarId)
}

/** A vevo ebben a bongeszo munkamenetben elkuldte-e a cimlepest ehhez a kosarhoz. */
export function olvasCimSzerkeszteset(
  tarolo: Tarolo,
  kosarId: string,
): boolean {
  try {
    const nyers = tarolo.getItem(PENZTAR_CIM_SZERKESZTVE_KULCS)
    if (nyers) {
      const ertek = JSON.parse(nyers) as { kosar?: unknown }
      if (ertek.kosar === kosarId) return true
    }
  } catch {
    // tiltott vagy alaktalan tarolo: a memoria dont
  }
  return memoria.has(kosarId)
}

const MEZOK = [
  "first_name",
  "last_name",
  "company",
  "address_1",
  "address_2",
  "postal_code",
  "city",
  "country_code",
  "province",
  "phone",
] as const

type MentettCim = HttpTypes.StoreCustomerAddress

/** A mentett cim a kosar-cim alakjaban: minden mezo a mentett cime (az ures is: a regi kosar-cimbol semmi nem szivarog at). */
function kosarCimkent(
  mentett: MentettCim,
  kosarCim: HttpTypes.StoreCartAddress | null | undefined,
): HttpTypes.StoreCartAddress {
  const cim: Record<string, unknown> = { ...(kosarCim ?? {}) }
  for (const mezo of MEZOK) cim[mezo] = mentett[mezo] ?? null
  cim.metadata = mentett.metadata ?? null
  return cim as unknown as HttpTypes.StoreCartAddress
}

/**
 * A kosar, amit a penztar cim-urlapjai kezdoertekkent olvasnak: belepett vevonel, amig a vevo nem szerkesztette a cimet ebben a menetben, a mentett alapertelmezett szallitasi es szamlazasi cim;
 * kulonben maga a kosar.
 */
export function penztarUrlapKosar<C extends HttpTypes.StoreCart | null>(
  kosar: C,
  vevo: HttpTypes.StoreCustomer | null,
  szerkesztve: boolean,
): C {
  if (!kosar || !vevo || szerkesztve) return kosar
  const orszagok = kosar.region?.countries?.map((c) => c.iso_2)
  const regioban = (a: MentettCim) =>
    !orszagok?.length || !a.country_code || orszagok.includes(a.country_code)
  const cimek = (vevo.addresses ?? []).filter(regioban)
  const szallitasi = cimek.find((a) => a.is_default_shipping)
  const szamlazasi = cimek.find((a) => a.is_default_billing)
  if (!szallitasi && !szamlazasi) return kosar
  // a delivery address without a billing one was agreed on the phone with a colleague (`/kosar-link`): the saved one does not take its place
  const kollegaCime =
    !!kosar.shipping_address?.address_1 && !kosar.billing_address
  return {
    ...kosar,
    shipping_address:
      szallitasi && !kollegaCime
        ? kosarCimkent(szallitasi, kosar.shipping_address)
        : kosar.shipping_address,
    billing_address: szamlazasi
      ? kosarCimkent(szamlazasi, kosar.billing_address)
      : kosar.billing_address,
  }
}

/** Van-e a belepett vevonek mentett alapertelmezett (szallitasi vagy szamlazasi) cime a kosar regiojaban: ekkor a pénztar a cim-lepessel indul, amig a vevo azt ebben a menetben el nem kuldte. */
export function vanMentettAlapCim(
  kosar: HttpTypes.StoreCart | null,
  vevo: HttpTypes.StoreCustomer | null,
): boolean {
  if (!kosar || !vevo) return false
  const orszagok = kosar.region?.countries?.map((c) => c.iso_2)
  return (vevo.addresses ?? []).some(
    (a) =>
      (a.is_default_shipping || a.is_default_billing) &&
      (!orszagok?.length ||
        !a.country_code ||
        orszagok.includes(a.country_code)),
  )
}
