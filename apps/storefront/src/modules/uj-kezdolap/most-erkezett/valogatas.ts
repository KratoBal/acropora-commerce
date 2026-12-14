import { isDay } from "@lib/util/livestock-arrival"
import { anyVariantPurchasable } from "@modules/products/components/stock-state/availability"

/**
 * A "MOST ERKEZETT" SOR VALOGATASA (A v2; card e4352fe7 + e9517f61). Az OS a termek metaadataban a `livestock_arrived` kulcsra egy JSON szoveget ir: `{"v":1,"arrived_on":"2026-12-10"}`, az UTOLSO valodi
 * bevetelezes napjat (a parja: OS `medusa-livestock-arrived.ts`, ket repo, nincs kozos csomag: ha a szoveg eltér, a sor nem hisz neki). Ez MAS, mint a `livestock_arrival` (az UTON levo allat).
 * Hogy mi "friss", a boltoldal dontese (az OS nem allit ablakot): `ERKEZETT_ABLAK_NAP` nap.
 *
 * KETTO ES FELE ESET, ES A SOR NEM HAZUDIK:
 * CSAK MEGVEHETO TERMEK KERUL A SORBA (barracuda 71500, e4352fe7 terve: "keszleten levokre szurve"): egy eladott egyedi darab nem marad a "Most erkezett" sorban megvehetetlen kartyakent. A megvehetoseg ugyanaz a szabaly, mint
 * a termeklapon (`anyVariantPurchasable`: nem kezelt keszlet, rendelheto utanrendelessel, vagy van darab); valtozat nelkuli termek nem megveheto. DE A SOR MODJAT (kulcsos vagy letrehozasi) a TELJES lista donti el, a szures utan
 * (barracuda 71502): a kulcs a termek tulajdonsaga, nem a megvehetosegé.
 *
 *   - van friss, kulccsal ellatott termek: csak ezek, a beerkezes napja szerint csokkenoen (a feliraton a nap);
 *   - egyetlen termeken sincs kulcs (az OS meg nem vetitette): a LETREHOZASI datum szerinti sor, "Uj a boltban" felirattal, nem beerkezesi allitassal;
 *   - van kulcs, de egyik sem friss: nincs sor (egy honapos erkezes nem "most erkezett").
 */
export const ERKEZETT_ABLAK_NAP = 30
export const ERKEZETT_DB = 6

export type Jelolt = {
  id: string
  created_at?: string | null
  metadata?: Record<string, unknown> | null
  variants?:
    | {
        manage_inventory?: boolean | null
        allow_backorder?: boolean | null
        inventory_quantity?: number | null
      }[]
    | null
}
export type ValogatottElem = {
  id: string
  /** a beerkezes napja (`YYYY-MM-DD`), vagy `null`, ha a sor a letrehozasi datumbol jon */
  erkezett: string | null
}

/** A termek beerkezesi napja a metaadatbol, vagy null: pontosan a szerzodes (v1, valodi nap, nincs mas kulcs). */
export function erkezettNap(
  metadata: Record<string, unknown> | null | undefined,
): string | null {
  const nyers = metadata?.livestock_arrived
  if (typeof nyers !== "string" || nyers === "") return null
  let ertek: unknown
  try {
    ertek = JSON.parse(nyers)
  } catch {
    return null
  }
  if (typeof ertek !== "object" || ertek === null || Array.isArray(ertek))
    return null
  const o = ertek as Record<string, unknown>
  if (o.v !== 1 || !isDay(o.arrived_on)) return null
  if (Object.keys(o).some((k) => !["v", "arrived_on"].includes(k))) return null
  return o.arrived_on
}

const napEltolas = (nap: string, napok: number): string =>
  new Date(Date.parse(`${nap}T00:00:00.000Z`) - napok * 86_400_000)
    .toISOString()
    .slice(0, 10)

export function mostErkezettValogatas(
  mind: readonly Jelolt[],
  ma: string,
  n: number = ERKEZETT_DB,
  ablak: number = ERKEZETT_ABLAK_NAP,
): ValogatottElem[] {
  /*
    A SOR MODJAT A TELJES LISTA DONTI EL, ES CSAK UTANA SZURUNK MEGVEHETORE (barracuda 71502, a #991-hez): ha a modot a megvehetoeken dontenenk, egy eladott, kulcsos darab eltunese
    a sort kulcsosbol "Uj a boltban" letrehozasi sorra billentene, vagyis olyan termekeket mutatna "ujkent", amelyeknek a beerkezeserol van adat, csak nem friss. A kulcs letezese a TERMEKROL szol,
    nem arrol, hogy most megveheto-e.
  */
  const kulcsosok = mind.flatMap((t, i) => {
    const nap = erkezettNap(t.metadata)
    return nap ? [{ t, nap, i, letrehozva: t.created_at ?? "" }] : []
  })
  if (kulcsosok.length > 0) {
    const hatar = napEltolas(ma, ablak)
    return kulcsosok
      .filter(
        (k) => k.nap >= hatar && k.nap <= ma && anyVariantPurchasable(k.t),
      )
      .sort(
        (a, b) =>
          (a.nap === b.nap ? 0 : a.nap < b.nap ? 1 : -1) ||
          (a.letrehozva === b.letrehozva
            ? 0
            : a.letrehozva < b.letrehozva
              ? 1
              : -1) ||
          a.i - b.i,
      )
      .slice(0, n)
      .map((k) => ({ id: k.t.id, erkezett: k.nap }))
  }
  return mind
    .filter((t) => anyVariantPurchasable(t))
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const ta = Date.parse(a.t.created_at ?? "")
      const tb = Date.parse(b.t.created_at ?? "")
      const x = Number.isNaN(ta) ? Number.NEGATIVE_INFINITY : ta
      const y = Number.isNaN(tb) ? Number.NEGATIVE_INFINITY : tb
      return y !== x ? y - x : a.i - b.i
    })
    .slice(0, n)
    .map(({ t }) => ({ id: t.id, erkezett: null }))
}

/** A beerkezes napja a feliraton: "dec. 12." / "12 Dec". */
export const rovidNap = (nap: string, nyelv: "hu" | "en"): string =>
  new Intl.DateTimeFormat(nyelv === "hu" ? "hu-HU" : "en-GB", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(new Date(`${nap}T00:00:00.000Z`))
