import type { Marka } from "@lib/data/brands"
import { listProducts } from "@lib/data/products"

import { csempekBol } from "./tiszta"
import type { Csempe } from "@modules/categories/templates/commerce/kategoria-csempek.data"

/** A marka termekei a kategoriaikkal (egy lekeres, legfeljebb 100), a csempekhez; hiba: nincs csempe (a lap enelkul is jo). */
export async function markaCsempek(
  marka: Marka,
  gyujtemenyId: string,
  countryCode: string,
): Promise<Csempe[]> {
  if (marka.show_tile_section === false) return []
  try {
    const {
      response: { products },
    } = await listProducts({
      countryCode,
      queryParams: {
        collection_id: [gyujtemenyId],
        limit: 100,
        // a Store API a kapcsolatot csak `*categories` alakban adja (a `categories.id` alak ures; merve a teszt Medusan); a valasz ~0,5 MB 100 termekre, a Next gyorsitotarazza
        fields: "id,thumbnail,*categories",
      },
    })
    return csempekBol(products, gyujtemenyId, marka.category_images ?? {})
  } catch {
    return []
  }
}
