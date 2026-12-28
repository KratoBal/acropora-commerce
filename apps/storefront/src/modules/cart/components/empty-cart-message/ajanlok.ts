import { listCategories } from "@lib/data/categories"
import type { Key } from "@lib/i18n/dictionary"
import { katalogusSzerkezet } from "@lib/szerver/katalogus-szerkezet"
import { leszarmazottAzonositok } from "@lib/util/kategoria-leszarmazottak"

/**
 * WHERE THE THREE TILES OF THE EMPTY CART LEAD (acrobot 83682, 2026-12-28; all three led to the whole shop). Each names the handles that serve it, in order of
 * preference: the first one the tree has with a published product in or below it wins. None: the whole shop, never an empty page and never a dead link.
 *
 * Measured on the live tree (2026-12-28): `wysiwyg` 6 products. The equipment tile has no category of its own (lights, pumps and skimmers are siblings), so it leads
 * to their common parent; the third one leads to the salt, the first thing it names, because salt, tests and food share no parent narrower than that.
 */
export const AJANLOK: readonly {
  cim: Key
  leiras: Key
  handlek: readonly string[]
}[] = [
  {
    cim: "cartPage.emptyOfferWysiwyg",
    leiras: "cartPage.emptyOfferWysiwygText",
    handlek: ["wysiwyg", "korallok"],
  },
  {
    cim: "cartPage.emptyOfferTech",
    leiras: "cartPage.emptyOfferTechText",
    handlek: ["termekek"],
  },
  {
    cim: "cartPage.emptyOfferConsumables",
    leiras: "cartPage.emptyOfferConsumablesText",
    handlek: ["tengeri-so"],
  },
]

const TELJES_BOLT = "/store"

/** The tiles' addresses, in the order of `AJANLOK`. Both reads are the cached ones the header menu uses; if either fails, the whole shop. */
export async function ajanlokUtjai(): Promise<string[]> {
  try {
    const [fa, szerkezet] = await Promise.all([
      listCategories({ fields: "id,handle,parent_category_id" }),
      katalogusSzerkezet(),
    ])
    return AJANLOK.map(({ handlek }) => {
      const cel = handlek.find((handle) => {
        const kategoria = fa.find((k) => k.handle === handle)
        return (
          !!kategoria &&
          szerkezet.darab(leszarmazottAzonositok(fa, kategoria.id)) > 0
        )
      })
      return cel ? `/categories/${cel}` : TELJES_BOLT
    })
  } catch (hiba) {
    console.warn(
      "[empty cart] no category tree or count, the tiles lead to the whole shop:",
      hiba,
    )
    return AJANLOK.map(() => TELJES_BOLT)
  }
}
