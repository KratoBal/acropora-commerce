/**
 * AZ A V2 NYITOOLDAL KATEGORIA-OSZLOPANAK SORAI (card e9517f61, A v2; acrobot 71373). Tiszta fuggveny: a bolt kategoria-fajabol es a darabszamokbol keszul, tehat merheto.
 *
 * A SORREND: elol a nem ures gyokerek (a bolt sajat `rank`-ja szerint, a `Termekek` KONTENER nelkul: az nem kategoria, hanem a tobbi gyokerrel egy szinten allo gyujto),
 * utana a kontener kozvetlen gyerekei (Vilagitastechnika, Aramoltatok, Szurok...), szinten `rank` szerint. Csak az kerul be, aminek van darabja es kapcsolhato (handle-je)
 * van. Legfeljebb `OSZLOP_MAX` sor; a tobbi a "Termekeink" menupont mogott marad. A darabszam a TELJES RESZFARA ertendo (leszarmazottakkal), ugyanaz, amit a kategorialap mutat.
 */
export type OszlopKategoria = {
  id: string
  name: string
  handle?: string | null
  rank?: number | null
  category_children?: readonly OszlopKategoria[] | null
}

export type OszlopSor = {
  id: string
  nev: string
  handle: string
  darab: number
}

export const OSZLOP_MAX = 11
export const KONTENER_HANDLE = "termekek"

const rangSzerint = (a: OszlopKategoria, b: OszlopKategoria) => {
  const ra = a.rank ?? 0
  const rb = b.rank ?? 0
  return ra !== rb ? ra - rb : a.name.localeCompare(b.name, "hu")
}

export function oszlopSorok(
  gyokerek: readonly OszlopKategoria[],
  /** kategoria-azonosito -> termekszam a teljes reszfara (a gyokereke es a kontener gyerekeie) */
  szamok: ReadonlyMap<string, number>,
  nevek: ReadonlyMap<string, string> = new Map(),
  max: number = OSZLOP_MAX,
): OszlopSor[] {
  const sor = (k: OszlopKategoria): OszlopSor | null => {
    const darab = szamok.get(k.id) ?? 0
    if (!k.handle || darab <= 0) return null
    return { id: k.id, nev: nevek.get(k.id) ?? k.name, handle: k.handle, darab }
  }
  const kontener = gyokerek.find((k) => k.handle === KONTENER_HANDLE)
  const sajat = [...gyokerek]
    .filter((k) => k !== kontener)
    .sort(rangSzerint)
    .map(sor)
  const gyerekei = [...(kontener?.category_children ?? [])]
    .sort(rangSzerint)
    .map(sor)
  const latott = new Set<string>()
  const ki: OszlopSor[] = []
  for (const elem of [...sajat, ...gyerekei]) {
    if (!elem || latott.has(elem.id)) continue
    latott.add(elem.id)
    ki.push(elem)
    if (ki.length >= max) break
  }
  return ki
}
