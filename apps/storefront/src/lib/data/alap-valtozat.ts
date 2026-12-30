import { sdk } from "@lib/config"

import { getCacheOptions } from "./cookies"

/**
 * THE VARIANT OF A PRODUCT THAT HAS NONE TO CHOOSE FROM IS NEVER NAMED. Medusa needs a variant on every product, so the
 * OS gives such a product one (option "Kivitel", value "Alap") and names it after the product when it creates it. A later
 * rename of the product leaves that name behind, and the cart showed it as a second line under the title (measured on the
 * test shop 2026-12-29: 140 of 1497 differ, two of them naming another article). `valtozatNev` only hides a name equal to
 * the product's, so the lines are marked here, by the product's option and not by any name.
 *
 * The cart and order routes do not return the options, so the products are asked for them (cached with the products). If
 * that fails, the lines stay as they came.
 */
type Opcio = {
  title?: string | null
  values?: { value?: string | null }[] | null
}

export const csakAlapValtozat = (opciok?: Opcio[] | null): boolean =>
  opciok?.length === 1 &&
  opciok[0].title === "Kivitel" &&
  opciok[0].values?.length === 1 &&
  opciok[0].values[0].value === "Alap"

type Sor = {
  product_id?: string | null
  variant?: { title?: string | null } | null
}

export async function alapValtozatNevNelkul<T extends Sor>(
  sorLista: T[][],
): Promise<T[][]> {
  const ids = Array.from(
    new Set(
      sorLista
        .flat()
        .filter((sor) => sor.variant?.title && sor.product_id)
        .map((sor) => sor.product_id as string),
    ),
  )
  if (!ids.length) return sorLista
  const alap = new Set<string>()
  try {
    // in pages: the order list carries many orders' products
    for (let i = 0; i < ids.length; i += 100) {
      const lap = ids.slice(i, i + 100)
      const { products } = await sdk.client.fetch<{
        products: { id: string; options?: Opcio[] | null }[]
      }>("/store/products", {
        query: {
          id: lap,
          limit: lap.length,
          fields: "id,options.title,options.values.value",
        },
        next: await getCacheOptions("products"),
        cache: "force-cache",
      })
      for (const termek of products) {
        if (csakAlapValtozat(termek.options)) alap.add(termek.id)
      }
    }
  } catch {
    return sorLista
  }
  return sorLista.map((sorok) =>
    sorok.map((sor) =>
      sor.variant && alap.has(sor.product_id as string)
        ? { ...sor, variant: { ...sor.variant, title: "" } }
        : sor,
    ),
  )
}
