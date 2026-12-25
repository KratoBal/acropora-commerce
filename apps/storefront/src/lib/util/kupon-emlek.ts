/**
 * A BEÍRT KUPONKÓD MEGJEGYZÉSE A BÖNGÉSZŐ MUNKAMENETÉBEN (card 2cc0fb18, 4/4; barracuda: "a megjegyzett kód csak a böngésző
 * munkamenetében éljen, nem a vevő fiókjában, és a sikeres rendeléssel törlődjön").
 *
 * MIÉRT KELL: a Medusa a kupont csak akkor tartja a kosáron, ha a kosárnak a kód alkalmazásakor már van olyan szállítási módja,
 * amire a kupon szól (mérve a teszt boltban, 2026-12-12: kód előbb, mód utána: a kód azonnal eltűnik; GLS-ről Foxpostra váltva
 * nem tér vissza). A vevő a kosár oldalon adja meg a kódot, a szállítási módot később választja, tehát a kód a pénztárban
 * csendben eltűnne. A kosár ezért megjegyzi, és minden szállításimód-választás után újra megpróbálja.
 *
 * A TÁROLÓ A KOSÁRHOZ KÖTÖTT: a bejegyzés a kosár azonosítóját hordozza. A sikeres rendelés után a vevő új kosarat kap, tehát a
 * régi bejegyzés nem érvényes rá (nincs külön törlés, amit el lehetne felejteni). A tároló (`sessionStorage`) hibára vagy
 * tiltásra nem dob: a kosár megjegyzés nélkül is működik, csak a kód nem tér vissza magától.
 */
export const KUPON_EMLEK_KULCS = "acr-kupon-kodok"

type Tarolo = Pick<Storage, "getItem" | "setItem">

const kanonikus = (kod: string) => kod.trim().toUpperCase()

function olvas(tarolo: Tarolo | undefined, kosarId: string): string[] {
  try {
    const nyers = tarolo?.getItem(KUPON_EMLEK_KULCS)
    if (!nyers) return []
    const adat = JSON.parse(nyers) as { kosar?: unknown; kodok?: unknown }
    if (adat.kosar !== kosarId || !Array.isArray(adat.kodok)) return []
    return adat.kodok.filter((k): k is string => typeof k === "string")
  } catch {
    return []
  }
}

function ir(tarolo: Tarolo | undefined, kosarId: string, kodok: string[]) {
  try {
    tarolo?.setItem(
      KUPON_EMLEK_KULCS,
      JSON.stringify({ kosar: kosarId, kodok }),
    )
  } catch {
    // tiltott vagy tele lévő tároló: a megjegyzés nélküli működés a mérték
  }
}

export const emlekezettKodok = (tarolo: Tarolo | undefined, kosarId: string) =>
  olvas(tarolo, kosarId)

export function kodMegjegyez(
  tarolo: Tarolo | undefined,
  kosarId: string,
  kod: string,
) {
  const mar = olvas(tarolo, kosarId)
  if (mar.some((k) => kanonikus(k) === kanonikus(kod))) return
  ir(tarolo, kosarId, [...mar, kod.trim()])
}

export function kodElfelejt(
  tarolo: Tarolo | undefined,
  kosarId: string,
  kod: string,
) {
  ir(
    tarolo,
    kosarId,
    olvas(tarolo, kosarId).filter((k) => kanonikus(k) !== kanonikus(kod)),
  )
}

/**
 * Az újraalkalmazás kódlistája: a kosáron lévők, utánuk a megjegyzettek közül azok, amik még nincsenek rajta. Ugyanaz a kód
 * nem kerül kétszer (a kis- és nagybetű itt nem számít; a Medusa a kódot betűre pontosan keresi, a kézzel beírt kódot ezért a
 * mező az elutasítás után nagybetűvel is elküldi).
 */
export function ujraAlkalmazandoKodok(
  kosaron: readonly string[],
  megjegyzett: readonly string[],
): string[] {
  const latott = new Set<string>()
  const ki: string[] = []
  for (const kod of [...kosaron, ...megjegyzett]) {
    const k = kanonikus(kod)
    if (!k || latott.has(k)) continue
    latott.add(k)
    ki.push(kod.trim())
  }
  return ki
}

/** Melyik kérdéses kód nem maradt a kosáron az alkalmazás után (kis- és nagybetű nélkül). */
export function elesettKodok(
  kertek: readonly string[],
  elfogadva: readonly string[],
): string[] {
  const rajta = new Set(elfogadva.map(kanonikus))
  return kertek.filter((kod) => !rajta.has(kanonikus(kod)))
}
