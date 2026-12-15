import { listCategories } from "@lib/data/categories"
import { listProducts } from "@lib/data/products"
import { TERMEKLISTA_MEZOK } from "@lib/util/termeklista-mezok"
import { anyVariantPurchasable } from "@modules/products/components/stock-state/availability"
import { kategoriaKepe, menubenLathato } from "@lib/util/kategoria-metaadat"
import { leszarmazottAzonositok } from "@lib/util/kategoria-leszarmazottak"
import type { HttpTypes } from "@medusajs/types"

export type CsempeAlkategoria = { id: string; nev: string; href: string }

export type Csempe = {
  id: string
  nev: string
  href: string
  /** A kategoria kepe, vagy a reszfa elso termekenek fotoja; nincs: `null` (a csempe nem rajzol kepet, generalt kep NEM). */
  kep: string | null
  /** A kategoria kozvetlen alkategoriai (az asztali ralepeskor latszanak). */
  alkategoriak: CsempeAlkategoria[]
  /** Igaz: a link szuro (a cim valtozik, a lista a dinamikus utra megy), tehat sima `<a>`, teljes betoltessel. */
  teljesBetoltes?: boolean
}

/** Ennyi alkategoria latszik egy csempe ralepett listajaban. */
export const CSEMPE_ALKATEGORIA_MAX = 8

/**
 * A FO- ES KOZTES KATEGORIA ALKATEGORIA-CSEMPEI (Balazs UNAS-mintaja, acrobot 72432: "eloszor az alkategoriak racsa: nagy kep + kategorianev"). Egy csempe kepe a KATEGORIA SAJAT kepe
 * (`image_url` metaadat, a `kategoriaKepe` szabalyaival); ahol nincs, a kategoria reszfajanak elso olyan termeke, amelynek van fotoja; ahol az sincs, nincs kep (a kirakat NEM general kepet).
 * Az alkategoriak az egy szinttel lejjebbi, a menubol nem kivett kategoriak. Egy lekeres a fa egeszere (a kategoria-lista mar gyorsitotarazott), egy kis lekeres csempenkent a kepre, ahol kell.
 */
export async function kategoriaCsempek(
  gyerekek: readonly {
    kategoria: HttpTypes.StoreProductCategory
    nev: string
  }[],
  countryCode: string,
): Promise<Csempe[]> {
  if (gyerekek.length === 0) return []
  const mind = await listCategories({
    fields: "id,name,handle,parent_category_id,rank,metadata",
  }).catch(() => [] as HttpTypes.StoreProductCategory[])
  // a kepjeloltek csempenkent, egyszerre (csak ahol nincs a kategoriának sajat kepe)
  const jeloltek = await Promise.all(
    gyerekek.map(({ kategoria }) =>
      kategoriaKepe(kategoria)
        ? Promise.resolve([] as string[])
        : kepJeloltek(mind, kategoria.id, countryCode),
    ),
  )
  // a kepek kiosztasa SORRENDBEN, testvéren belül ismétlődés nélkül: ami mar kepe egy testvernek, azt a kovetkezo nem kapja
  const hasznalt = new Set<string>()
  return gyerekek.map(({ kategoria, nev }, index) => {
    const sajat = kategoriaKepe(kategoria)
    const kep =
      sajat ?? jeloltek[index]!.find((jelolt) => !hasznalt.has(jelolt)) ?? null
    if (kep) hasznalt.add(kep)
    const alkategoriak = mind
      .filter(
        (k) =>
          k.parent_category_id === kategoria.id &&
          Boolean(k.handle) &&
          menubenLathato(k),
      )
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .slice(0, CSEMPE_ALKATEGORIA_MAX)
      .map((k) => ({
        id: k.id,
        nev: (k.name ?? "").trim(),
        href: `/categories/${k.handle}`,
      }))
    return {
      id: kategoria.id,
      nev,
      href: `/categories/${kategoria.handle}`,
      kep,
      alkategoriak,
    }
  })
}

/** Ennyi termeket nez meg a kategoria reszfajabol a kepert (a legdragabb keszleten levo a jelolt: az jellemzoen a keszulek, nem a tartozek). */
const KEP_MINTA = 30

/**
 * A KATEGORIA KEPJELOLTJEI, SORRENDBEN: a reszfa termekei kozul (egy kis mintabol) a vasarolhato, fotoval rendelkezok, a legdragabbtol (acrobot 72629: az elso termek helyett a keszleten levo
 * FO termek, ne egy alkatresz fotoja). Hiba vagy ures reszfa: nincs jelolt.
 */
async function kepJeloltek(
  mind: readonly HttpTypes.StoreProductCategory[],
  kategoriaId: string,
  countryCode: string,
): Promise<string[]> {
  try {
    const {
      response: { products },
    } = await listProducts({
      countryCode,
      queryParams: {
        category_id: leszarmazottAzonositok(mind, kategoriaId),
        limit: KEP_MINTA,
        fields: TERMEKLISTA_MEZOK,
      },
    })
    const ar = (termek: HttpTypes.StoreProduct) =>
      Math.max(
        0,
        ...(termek.variants ?? []).map(
          (v) => v.calculated_price?.calculated_amount ?? 0,
        ),
      )
    return products
      .filter((termek) => termek.thumbnail && anyVariantPurchasable(termek))
      .sort((a, b) => ar(b) - ar(a))
      .map((termek) => termek.thumbnail as string)
  } catch {
    // a kep hianya nem akadaly: a csempe kep nelkul is link
    return []
  }
}
