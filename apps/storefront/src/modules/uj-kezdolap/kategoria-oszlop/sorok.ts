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

/** A bolt egy kategoriaja a lapos listabol, a kategoria-kezelo jelzojevel (`metadata.homepage_side`). */
export type JeloltKategoria = {
  id: string
  name: string
  handle?: string | null
  rank?: number | null
  parent_category_id?: string | null
  metadata?: Record<string, unknown> | null
}

/**
 * A NYITOLAPON OLDALT JELOLT KATEGORIAK (card adf9ee85; az OS kategoria-kezeloje: "Nyitolapon oldalt (bal oszlop)", `homepage_side: true`), a fa
 * sorrendjeben: a gyokerek `rank` szerint, mindegyik utan a sajat reszfaja melysegi bejarassal, a testverek szinten `rank` szerint. Barmely
 * szintrol jelolheto. Ures lista, ha egyetlen kategoria sincs jelolve: akkor a hivo a regi szabalyt (`oszlopSorok`) hasznalja, tehat a
 * vetites elott (es egy bolt, ahol senki nem jelolt) az oszlop valtozatlan. A ciklus ellen a bejaras minden kategoriat legfeljebb egyszer
 * lat; egy szulo nelkul maradt (a listaban nem szereplo szulot nevezo) kategoria nem gyoker, tehat kimarad.
 */
export function jeloltOszlopKategoriak(
  mind: readonly JeloltKategoria[],
  jelolt: (k: JeloltKategoria) => boolean,
): JeloltKategoria[] {
  if (!mind.some(jelolt)) return []
  const gyerekei = new Map<string, JeloltKategoria[]>()
  for (const k of mind) {
    const szulo = k.parent_category_id ?? ""
    gyerekei.set(szulo, [...(gyerekei.get(szulo) ?? []), k])
  }
  const latott = new Set<string>()
  const ki: JeloltKategoria[] = []
  const bejar = (szulo: string) => {
    for (const k of [...(gyerekei.get(szulo) ?? [])].sort(rangSzerint)) {
      if (latott.has(k.id)) continue
      latott.add(k.id)
      if (jelolt(k)) ki.push(k)
      bejar(k.id)
    }
  }
  bejar("")
  return ki
}

/**
 * A JELOLT KATEGORIAK SORAI: nincs plafon (a boltos jelolte ki, mennyi alljon ott; a tobbi az "Osszes kategoria" sor mogott), de ugyanaz a
 * szures, mint a regi szabalynal: handle es termek nelkuli kategoria nem sor (egy ures lapra vivo link rosszabb a hianyzonal).
 */
export function jeloltOszlopSorok(
  jeloltek: readonly JeloltKategoria[],
  szamok: ReadonlyMap<string, number>,
  nevek: ReadonlyMap<string, string> = new Map(),
): OszlopSor[] {
  return jeloltek.flatMap((k) => {
    const darab = szamok.get(k.id) ?? 0
    if (!k.handle || darab <= 0) return []
    return [
      { id: k.id, nev: nevek.get(k.id) ?? k.name, handle: k.handle, darab },
    ]
  })
}
