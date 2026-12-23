import { sdk } from "@lib/config"
import { getRegion } from "@lib/data/regions"
import {
  szerkezetEpit,
  type KatalogusSzerkezet,
  type SzerkezetTermek,
} from "@lib/util/katalogus-szerkezet"
import { korlattalFuttat } from "@lib/util/korlattal-futtat"

/**
 * THE CATALOGUE'S STRUCTURE, KEPT READY IN MEMORY (card bcc3abed, opening condition of the new shop).
 *
 * WHY. After a price or stock change every ready page is dropped, and each page made again asked the shop for the same numbers: the
 * menu's, the homepage column's and the category tiles' counts, the brand counter, the tiles' photos. Measured 2026-12-23 on the
 * test shop's look: 117 to 160 backend requests for ONE visitor's one page, about two thirds of them for these, although neither a
 * price nor a stock change alters them. Medusa answers them one after the other, so visitors queued.
 *
 * WHAT. One read of the catalogue (one request per hundred products) gives all of them. It runs when the server starts and every ten
 * minutes after, on a timer, OUTSIDE any page: no visitor waits for it. A page waits only in the first seconds of a new server.
 *
 * HOW OLD IT MAY BE. Ten minutes, plus the page's own five: a count or a brand row may lag that much behind a product that was just
 * published or hidden. A category change does not wait: `/api/revalidate` refreshes this first, then drops the pages. A price or a
 * stock figure is never served from here.
 *
 * ON `globalThis`, because the start-up hook and the pages are separate bundles with separate module instances.
 */
export const SZERKEZET_FRISSITES_MS = 10 * 60_000
/** A server that starts before the shop answers tries again this soon, until the first success. */
export const SZERKEZET_UJRAPROBA_MS = 30_000

const LAP_MERET = 100
/** 3000 products; above it the counts would silently fall short, so the log says it. */
const LAPOK_FELSO_HATARA = 30
/** Medusa works these off one after the other; more at once only holds up the visitors' own requests. */
const PARHUZAMOS_LAP = 3

/**
 * `*categories`, not `categories.id`: the Store API answers the narrow form with NO categories at all (measured 2026-12-23), and an
 * empty category list would read as an empty shop.
 */
const MEZOK =
  "id,thumbnail,collection.id,collection.title,*categories,variants.id,variants.manage_inventory,variants.allow_backorder,+variants.inventory_quantity,*variants.calculated_price"

type Tarolo = {
  szerkezet: KatalogusSzerkezet | null
  fut: Promise<KatalogusSzerkezet> | null
  idozito: ReturnType<typeof setTimeout> | null
}

const KULCS = Symbol.for("acropora.katalogus-szerkezet")
const tarolo = (): Tarolo => {
  const g = globalThis as { [KULCS]?: Tarolo }
  return (g[KULCS] ??= { szerkezet: null, fut: null, idozito: null })
}

/**
 * `lapbol`: a PAGE is reading (a new server's first seconds, or the build). Its request goes through the page cache, because a
 * `no-store` one would make the page dynamic. The timer and the category event always ask the shop itself.
 */
async function beolvas(lapbol: boolean): Promise<KatalogusSzerkezet> {
  const region = await getRegion(process.env.NEXT_PUBLIC_DEFAULT_REGION || "hu")
  if (!region) throw new Error("catalogue structure: no region")
  const lap = (index: number) =>
    sdk.client.fetch<{ products: SzerkezetTermek[]; count: number }>(
      "/store/products",
      {
        method: "GET",
        query: {
          limit: LAP_MERET,
          offset: index * LAP_MERET,
          region_id: region.id,
          fields: MEZOK,
        },
        ...(lapbol
          ? {
              next: { revalidate: SZERKEZET_FRISSITES_MS / 1000 },
              cache: "force-cache" as const,
            }
          : { cache: "no-store" as const }),
      },
    )
  const elso = await lap(0)
  const lapok = Math.ceil(elso.count / LAP_MERET)
  if (lapok > LAPOK_FELSO_HATARA)
    console.warn(
      `[katalogus-szerkezet] ${elso.count} products, only the first ${LAPOK_FELSO_HATARA * LAP_MERET} are counted`,
    )
  const tobbi = await korlattalFuttat(
    Array.from(
      { length: Math.max(Math.min(lapok, LAPOK_FELSO_HATARA) - 1, 0) },
      (_, i) => () => lap(i + 1),
    ),
    PARHUZAMOS_LAP,
  )
  const termekek = [elso, ...tobbi].flatMap(({ products }) => products)
  // a changed answer shape must not empty the menu: every root would count zero
  if (termekek.length > 0 && !termekek.some((t) => t.categories?.length))
    throw new Error("catalogue structure: no product came with a category")
  return szerkezetEpit(termekek)
}

/** One read runs at a time, whoever asks; a failed one leaves the previous structure in place. */
function olvasas(lapbol: boolean): Promise<KatalogusSzerkezet> {
  const t = tarolo()
  t.fut ??= beolvas(lapbol)
    .then((szerkezet) => (t.szerkezet = szerkezet))
    .finally(() => {
      t.fut = null
    })
  return t.fut
}

/** The structure for a page: the ready one, or, in a new server's first seconds, the one being read. */
export async function katalogusSzerkezet(): Promise<KatalogusSzerkezet> {
  return tarolo().szerkezet ?? olvasas(true)
}

/**
 * After a category change: a read that STARTS now. One already running may have begun before the change, so it is waited out first.
 */
export async function szerkezetUjraolvasas(): Promise<void> {
  await tarolo().fut?.catch(() => undefined)
  await olvasas(false)
}

/** The timer, from the start-up hook. A second call does not start a second one. */
export function szerkezetFigyelo(): void {
  const t = tarolo()
  if (t.idozito) return
  const kor = async () => {
    try {
      await olvasas(false)
    } catch (hiba) {
      console.error("[katalogus-szerkezet] refresh failed:", hiba)
    }
    t.idozito = setTimeout(
      kor,
      t.szerkezet ? SZERKEZET_FRISSITES_MS : SZERKEZET_UJRAPROBA_MS,
    )
    t.idozito.unref?.()
  }
  t.idozito = setTimeout(kor, 0)
}
