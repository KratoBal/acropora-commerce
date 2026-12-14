import { listCategories } from "@lib/data/categories"
import { listProducts } from "@lib/data/products"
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
  return Promise.all(
    gyerekek.map(async ({ kategoria, nev }) => {
      const sajatKep = kategoriaKepe(kategoria)
      const kep =
        sajatKep ?? (await elsoTermekKepe(mind, kategoria.id, countryCode))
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
    }),
  )
}

async function elsoTermekKepe(
  mind: readonly HttpTypes.StoreProductCategory[],
  kategoriaId: string,
  countryCode: string,
): Promise<string | null> {
  try {
    const {
      response: { products },
    } = await listProducts({
      countryCode,
      queryParams: {
        category_id: leszarmazottAzonositok(mind, kategoriaId),
        limit: 6,
        fields: "id,thumbnail",
      },
    })
    return products.find((p) => p.thumbnail)?.thumbnail ?? null
  } catch {
    // a kep hianya nem akadaly: a csempe kep nelkul is link
    return null
  }
}
