/**
 * A SZALLITASI MOD MEGEROSITESE (Balazs 2026-12-16 19:25, acrobot 75523/75530: "mindenhol a gombot nyomtam", es a fizetesi lepesen mar egy szallitasi mod allt, amit nem o valasztott). A kosarban allo szallitasi mod
 * NEM bizonyitek arra, hogy a vevo valasztott: egy korabbi munkamenet, egy teszt vagy a kosar lap elovalasztasa is odarakhatta. A mod csak akkor szamit valasztottnak, ha a vevo EBBEN A BONGESZO
 * MUNKAMENETBEN a kosarhoz kotve kivalasztotta (a szallitasi lepesen vagy a kosar lap valasztojaban), es a kosar modja ugyanaz. Kulonben a szallitasi lepes semmit nem jelol ki, a "Tovabb" nem enged, a kosar gombja a
 * szallitasi lepesre visz. Minden tarolasi hiba (privat ablak, tiltott tarolo) csendben "nincs megerosites": a vevo ujra valaszt, es az a biztonsagos irany.
 */
export const SZALLITAS_MEGEROSITES_KULCS = "acropora.szallitas.megerosites"

type Tarolo = Pick<Storage, "getItem" | "setItem" | "removeItem">

/**
 * A TARTALEK: ha a bongeszo a webhely-adatot tiltja (Chrome "minden suti tiltasa", egyes ceges profilok, beagyazott bongeszok), a `sessionStorage` hozzaferese DOB, es a megerosites sehova nem irodna: a vevo kivalasztana a
 * modot, a fizetesi lepes megnyilna, a kosar frissulne, es a lepes visszadobna a szallitasira, ujra es ujra (barracuda 75553). Ezert a megerosites a tarolo hibajakor egy modul-szintu, MEMORIABAN tartott terkepre ir
 * (kosar -> opcio), es onnan olvas: az oldal-munkamenetben ugyanazt adja, mint a tarolo adna; ujratoltes utan elvesz, ami a "megerositetlen", azaz a biztonsagos irany. A terkep CSAK tarolo-hiba eseten ir es olvas.
 */
const memoria = new Map<string, string>()

const NINCS_TAROLO: Tarolo = {
  getItem: () => {
    throw new Error("nincs bongeszo-tarolo")
  },
  setItem: () => {
    throw new Error("nincs bongeszo-tarolo")
  },
  removeItem: () => {
    throw new Error("nincs bongeszo-tarolo")
  },
}

/**
 * A bongeszo munkamenet-tarolloja; ha mar maga a `window.sessionStorage` elerese dob (tiltott webhely-adat), egy tarolo, aminek minden hivasa dob: a megerosites ilyenkor a memoria-tartalekra esik.
 */
export const bongeszoTarolo = (): Tarolo => {
  try {
    return window.sessionStorage
  } catch {
    return NINCS_TAROLO
  }
}

/** Teszt-seged: a memoria-tartalek uritese (a termelesi kod nem hivja). */
export const torolMegerositesMemoriat = (): void => memoria.clear()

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
    memoria.set(kosarId, opcioId)
  }
}

/** A megerositett opcio azonositoja EZEN a kosaron, vagy `null`. */
export function olvasMegerositest(
  tarolo: Tarolo,
  kosarId: string,
): string | null {
  let nyers: string | null
  try {
    nyers = tarolo.getItem(SZALLITAS_MEGEROSITES_KULCS)
  } catch {
    return memoria.get(kosarId) ?? null
  }
  if (nyers) {
    try {
      const ertek = JSON.parse(nyers) as { kosar?: unknown; opcio?: unknown }
      if (
        ertek.kosar === kosarId &&
        typeof ertek.opcio === "string" &&
        ertek.opcio
      )
        return ertek.opcio
    } catch {
      // alaktalan ertek: nincs megerosites a tarolobol
    }
  }
  return memoria.get(kosarId) ?? null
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
