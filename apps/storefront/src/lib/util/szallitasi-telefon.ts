/**
 * NINCS CSOMAG TELEFONSZAM NELKUL (kartya 125456f5, a 2026-12-28-i vevoi vegigjaras): a cim lepesen a telefonszam nem kotelezo, az OS viszont szam nelkul nem tud
 * Foxpost-, GLS- vagy MPL-csomagot feladni. Futaros vagy csomagpontos mod mellett a Szallitas lepes keri be; bolti atvetelnel es tisztan ajandekkartyanal nem kell.
 *
 * A MERCE UGYANAZ, MINT A HATTEREN (`delivery-phone.ts`): szamjegyek a szokasos elvalasztokkal, 9-tol 15 jegyig. Egy "-" vagy ket szamjegy nem telefonszam.
 */
export const hasznalhatoTelefon = (ertek: unknown): boolean =>
  typeof ertek === "string" &&
  /^\+?\d{9,15}$/.test(ertek.replace(/[\s\-/().]/g, ""))

type Cimes = {
  shipping_address?: { phone?: string | null } | null
  billing_address?: { phone?: string | null } | null
}

/** Az OS a szallitasi cim szamat adja a futarnak, ha nincs, a szamlazasi cimet (`webshop-order-parcel.rules.ts`). */
export const kosarTelefonja = (kosar: Cimes): string =>
  kosar.shipping_address?.phone?.trim() ||
  kosar.billing_address?.phone?.trim() ||
  ""

type Modos = {
  shipping_methods?: { shipping_option_id?: string | null }[] | null
}
type Opcio = { id: string }

const atveteli = (opcio: Opcio): boolean =>
  (opcio as { service_zone?: { fulfillment_set?: { type?: string } } })
    .service_zone?.fulfillment_set?.type === "pickup"

/**
 * A fizetesi es az ellenorzo lepes orzoje: a kosarban futaros mod all, es nincs hozza hasznalhato szam. Ha a szallitasi lehetosegek nem jottek meg (vagy a mod nincs
 * koztuk), nem allit semmit: a hatter a kartya inditasa elott es a leadasnal ugyis elutasit.
 */
export const hianyzikASzallitasiTelefon = (
  kosar: Cimes & Modos,
  opciok: readonly Opcio[] | null | undefined,
): boolean => {
  const futaros = (kosar.shipping_methods ?? []).some((mod) => {
    const opcio = opciok?.find((o) => o.id === mod.shipping_option_id)
    return !!opcio && !atveteli(opcio)
  })
  return futaros && !hasznalhatoTelefon(kosarTelefonja(kosar))
}
