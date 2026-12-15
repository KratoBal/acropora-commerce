/**
 * A KOSARBAN KIVALASZTOTT SZALLITASI MOD ELOVALASZTASA (A v2 kosar, acrobot 73256 "(A)"): a kosar lapon a vevo kivalaszt egy szallitasi opciot, ez CSAK emlekezet a bongeszo munkamenetben: a kosar nem allit be szallitasi modot,
 * nincs bolti iras. A penztar szallitasi lepese, ha meg nincs a kosaron szallitasi mod, EZT hozza elore kivalasztva; a vevo ott megerositi. A kulcs a kosarhoz kotott (egy masik kosar elovalasztasat nem olvassuk), a tarolo
 * kicserelheto (teszt), es minden hiba (privat ablak, tiltott tarolo) csendben "nincs elovalasztas".
 */
export const SZALLITAS_ELOVAL_KULCS = "acropora.szallitas.eloval"

type Tarolo = Pick<Storage, "getItem" | "setItem" | "removeItem">

export function mentElovalasztast(
  tarolo: Tarolo,
  kosarId: string,
  opcioId: string,
): void {
  try {
    tarolo.setItem(
      SZALLITAS_ELOVAL_KULCS,
      JSON.stringify({ kosar: kosarId, opcio: opcioId }),
    )
  } catch {
    // nincs tarolo: nincs elovalasztas, a penztar a maga modjan megy
  }
}

/** Az elovalasztott opcio azonositoja EZEN a kosaron, vagy `null`. */
export function olvasElovalasztast(
  tarolo: Tarolo,
  kosarId: string,
): string | null {
  try {
    const nyers = tarolo.getItem(SZALLITAS_ELOVAL_KULCS)
    if (!nyers) return null
    const ertek = JSON.parse(nyers) as { kosar?: unknown; opcio?: unknown }
    return ertek.kosar === kosarId && typeof ertek.opcio === "string"
      ? ertek.opcio
      : null
  } catch {
    return null
  }
}

export function torolElovalasztast(tarolo: Tarolo): void {
  try {
    tarolo.removeItem(SZALLITAS_ELOVAL_KULCS)
  } catch {
    // nincs tarolo: nincs mit torolni
  }
}
