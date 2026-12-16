/**
 * A SZALLITASI MOD MEGEROSITESE (Balazs 2026-12-16 19:25, acrobot 75523/75530: "mindenhol a gombot nyomtam", es a fizetesi lepesen mar egy szallitasi mod allt, amit nem o valasztott). A kosarban allo szallitasi mod
 * NEM bizonyitek arra, hogy a vevo valasztott: egy korabbi munkamenet, egy teszt vagy a kosar lap elovalasztasa is odarakhatta. A mod csak akkor szamit valasztottnak, ha a vevo EBBEN A BONGESZO
 * MUNKAMENETBEN a kosarhoz kotve kivalasztotta (a szallitasi lepesen vagy a kosar lap valasztojaban), es a kosar modja ugyanaz. Kulonben a szallitasi lepes semmit nem jelol ki, a "Tovabb" nem enged, a kosar gombja a
 * szallitasi lepesre visz. Minden tarolasi hiba (privat ablak, tiltott tarolo) csendben "nincs megerosites": a vevo ujra valaszt, es az a biztonsagos irany.
 */
export const SZALLITAS_MEGEROSITES_KULCS = "acropora.szallitas.megerosites"

type Tarolo = Pick<Storage, "getItem" | "setItem" | "removeItem">

export function mentMegerositest(
  tarolo: Tarolo,
  kosarId: string,
  opcioId: string,
): void {
  try {
    tarolo.setItem(
      SZALLITAS_MEGEROSITES_KULCS,
      JSON.stringify({ kosar: kosarId, opcio: opcioId }),
    )
  } catch {
    // nincs tarolo: a vevo ujra valaszt
  }
}

/** A megerositett opcio azonositoja EZEN a kosaron, vagy `null`. */
export function olvasMegerositest(
  tarolo: Tarolo,
  kosarId: string,
): string | null {
  try {
    const nyers = tarolo.getItem(SZALLITAS_MEGEROSITES_KULCS)
    if (!nyers) return null
    const ertek = JSON.parse(nyers) as { kosar?: unknown; opcio?: unknown }
    return ertek.kosar === kosarId &&
      typeof ertek.opcio === "string" &&
      ertek.opcio
      ? ertek.opcio
      : null
  } catch {
    return null
  }
}

/**
 * Megerositett-e a kosarban allo szallitasi mod: a kosar utolso modja ugyanaz, amit a vevo kivalasztott. A visszaadott ertek a mod azonositoja, vagy `null` (nincs mod, vagy nem o valasztotta).
 */
export function megerositettMod(
  tarolo: Tarolo,
  kosarId: string,
  kosarModOpcio: string | null | undefined,
): string | null {
  if (!kosarModOpcio) return null
  return olvasMegerositest(tarolo, kosarId) === kosarModOpcio
    ? kosarModOpcio
    : null
}
