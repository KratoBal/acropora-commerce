/**
 * AZ "OSSZES KATEGORIA" OLDAL FAJA (card adf9ee85, `/{orszag}/kategoriak`). Tiszta fuggveny: a bolt lapos kategoria-listajabol es a
 * nem ures gyokerek listajabol (a fejlec menujenek ugyanaz a szabalya: `listNonEmptyRootCategories`) epiti a megjelenitendo fat.
 *
 * A gyokerek a kapott sorrendben allnak (a bolt `rank`-ja), az ures gyoker kimarad (egy ures lapra vivo csoport rosszabb a hianyzonal); a
 * gyerekek minden szinten `rank` szerint, utana nev szerint. A teljes melyseg megjelenik (a fank ot szintu). A ciklus ellen minden
 * kategoria legfeljebb egyszer kerul a fara; handle nelkuli kategoria nem csomopont (nincs hova vinnie), es az alatta allok sem.
 */
export type FaKategoria = {
  id: string
  name: string
  handle?: string | null
  rank?: number | null
  parent_category_id?: string | null
}

export type FaCsomopont = {
  id: string
  nev: string
  handle: string
  /** A teljes reszfa termekszama, ahol ismert (a gyokereknel); mashol null. */
  darab: number | null
  gyerekek: FaCsomopont[]
}

const rangSzerint = (a: FaKategoria, b: FaKategoria) => {
  const ra = a.rank ?? 0
  const rb = b.rank ?? 0
  return ra !== rb ? ra - rb : a.name.localeCompare(b.name, "hu")
}

export function osszesKategoriaFa(
  mind: readonly FaKategoria[],
  /** a nem ures gyokerek azonositoi, a megjelenitesi sorrendben */
  gyokerek: readonly string[],
  szamok: ReadonlyMap<string, number> = new Map(),
  nevek: ReadonlyMap<string, string> = new Map(),
): FaCsomopont[] {
  const szerintId = new Map(mind.map((k) => [k.id, k]))
  const gyerekei = new Map<string, FaKategoria[]>()
  for (const k of mind) {
    if (!k.parent_category_id) continue
    gyerekei.set(k.parent_category_id, [
      ...(gyerekei.get(k.parent_category_id) ?? []),
      k,
    ])
  }
  const latott = new Set<string>()
  const csomopont = (k: FaKategoria): FaCsomopont | null => {
    if (!k.handle || latott.has(k.id)) return null
    latott.add(k.id)
    return {
      id: k.id,
      nev: nevek.get(k.id) ?? k.name,
      handle: k.handle,
      darab: szamok.get(k.id) ?? null,
      gyerekek: [...(gyerekei.get(k.id) ?? [])]
        .sort(rangSzerint)
        .flatMap((g) => {
          const c = csomopont(g)
          return c ? [c] : []
        }),
    }
  }
  return gyokerek.flatMap((id) => {
    const k = szerintId.get(id)
    if (!k || k.parent_category_id) return []
    const c = csomopont(k)
    return c ? [c] : []
  })
}
