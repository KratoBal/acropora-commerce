/**
 * A VEVO MEGNEZETT TERMEKEI, A BONGESZOBEN (card e9517f61, A v2; acrobot 71375: "a Mert ezt nezted bongeszobol, ures elozmenynel rejtve"). A termeklap jegyzi, az uj nyitooldal olvassa.
 *
 * NEM FIOKHOZ KOTOTT: a LISTA a bongeszoben el (egy `localStorage` kulcs, legfeljebb `MEGNEZETT_MAX` bejegyzes, elol a legujabb, ugyanaz a termek egyszer), a szerver csak az UTOLSO handle-t kapja,
 * a "Mert ezt nezted" sor kerelesekor, kerelesenkent, tarolas nelkul (barracuda 71414). A tarolo hibaja
 * (tiltott, tele, serult tartalom) nem dob: a sor ilyenkor egyszeruen nem jelenik meg.
 */
export const MEGNEZETT_KULCS = "acr-megnezett"
export const MEGNEZETT_MAX = 10

export type MegnezettTermek = { handle: string; title: string }
type Tarolo = Pick<Storage, "getItem" | "setItem">

function olvas(tarolo: Tarolo | undefined): MegnezettTermek[] {
  try {
    const nyers = tarolo?.getItem(MEGNEZETT_KULCS)
    if (!nyers) return []
    const lista = JSON.parse(nyers) as unknown
    if (!Array.isArray(lista)) return []
    return lista.flatMap((elem) => {
      const e = elem as Partial<MegnezettTermek> | null
      return e &&
        typeof e.handle === "string" &&
        e.handle !== "" &&
        typeof e.title === "string"
        ? [{ handle: e.handle, title: e.title }]
        : []
    })
  } catch {
    return []
  }
}

export function megnezettFelvesz(
  tarolo: Tarolo | undefined,
  termek: MegnezettTermek,
) {
  if (!termek.handle) return
  const lista = [
    { handle: termek.handle, title: termek.title },
    ...olvas(tarolo).filter((e) => e.handle !== termek.handle),
  ].slice(0, MEGNEZETT_MAX)
  try {
    tarolo?.setItem(MEGNEZETT_KULCS, JSON.stringify(lista))
  } catch {
    // tiltott vagy tele levo tarolo: megnezett-lista nelkul a sor rejtve marad
  }
}

/** A legutoljara megnezett termek, vagy `null` (ures elozmeny: a sor nem jelenik meg). */
export const utolsoMegnezett = (
  tarolo: Tarolo | undefined,
): MegnezettTermek | null => olvas(tarolo)[0] ?? null
