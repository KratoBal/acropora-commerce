import type { MerokodEsemeny, Tetel } from "./merokod-esemenyek"

/**
 * THE ITEMS OF THE E-COMMERCE EVENTS, FROM THE SHOP'S OWN DATA (card dc8cabd2 continued; acrobot 71656). Pure builders: a product and a variant (the product page, the add-to-cart buttons),
 * a cart's lines (begin_checkout), an order (purchase). Nothing is invented: an item without a name, an identifier or a price is not an item, and an event without a usable item is not an
 * event (`null`; the pages then send nothing). Amounts are the shop's own whole forints.
 */
type ValtozatLike = {
  id?: string | null
  sku?: string | null
  calculated_price?: { calculated_amount?: number | null } | null
}
type TermekLike = {
  title?: string | null
  handle?: string | null
  collection?: { title?: string | null } | null
  categories?: Array<{
    id?: string | null
    name?: string | null
    parent_category_id?: string | null
  }> | null
}

/** The deepest category of a product (one that no other of its categories has as parent). */
function legmelyebbKategoria(termek: TermekLike): string | null {
  const katok = termek.categories ?? []
  if (katok.length === 0) return null
  const szulok = new Set(katok.map((k) => k.parent_category_id).filter(Boolean))
  const levelek = katok.filter((k) => !szulok.has(k.id))
  return ((levelek.length ? levelek : katok)[0]?.name ?? "").trim() || null
}

export function termekTetel(
  termek: TermekLike,
  valtozat: ValtozatLike | null | undefined,
  mennyiseg: number,
): Tetel | null {
  const id = valtozat?.sku?.trim() || valtozat?.id || ""
  const ar = valtozat?.calculated_price?.calculated_amount
  const nev = (termek.title ?? "").trim()
  if (!id || !nev || typeof ar !== "number") return null
  return {
    id,
    name: nev,
    price: ar,
    quantity: mennyiseg,
    category: legmelyebbKategoria(termek),
    brand: termek.collection?.title ?? null,
  }
}

/** view_item (quantity 1) or add_to_cart (the quantity put into the cart) of a product's variant; the value is price times quantity. */
export function termekEsemeny(
  nev: "view_item" | "add_to_cart",
  termek: TermekLike,
  valtozat: ValtozatLike | null | undefined,
  mennyiseg = 1,
): MerokodEsemeny | null {
  const tetel = termekTetel(termek, valtozat, mennyiseg)
  return tetel
    ? { nev, tetelek: [tetel], value: tetel.price * tetel.quantity }
    : null
}

type SorLike = {
  variant_sku?: string | null
  variant_id?: string | null
  product_title?: string | null
  title?: string | null
  unit_price?: number | null
  quantity?: number | null
}

function sorTetelek(sorok: readonly SorLike[] | null | undefined): Tetel[] {
  const ki: Tetel[] = []
  for (const sor of sorok ?? []) {
    const id = sor.variant_sku?.trim() || sor.variant_id || ""
    const nev = (sor.product_title ?? sor.title ?? "").trim()
    if (!id || !nev || typeof sor.unit_price !== "number") continue
    ki.push({
      id,
      name: nev,
      price: sor.unit_price,
      quantity: sor.quantity ?? 0,
    })
  }
  return ki
}

/** begin_checkout of a cart's lines: the value is the sum of price times quantity of the lines. */
export function kosarEsemeny(
  sorok: readonly SorLike[] | null | undefined,
): MerokodEsemeny | null {
  const tetelek = sorTetelek(sorok)
  if (tetelek.length === 0) return null
  return {
    nev: "begin_checkout",
    tetelek,
    value: tetelek.reduce((n, t) => n + t.price * t.quantity, 0),
  }
}

/** purchase of an order: the transaction id is the order number the shop shows the buyer (`display_id`), the value what the order totals. */
export function rendelesEsemeny(
  rendeles:
    | {
        display_id?: number | string | null
        total?: number | null
        items?: readonly SorLike[] | null
      }
    | null
    | undefined,
): MerokodEsemeny | null {
  const tranzakcio = String(rendeles?.display_id ?? "").trim()
  const tetelek = sorTetelek(rendeles?.items)
  if (!tranzakcio || tetelek.length === 0) return null
  const value =
    typeof rendeles?.total === "number"
      ? rendeles.total
      : tetelek.reduce((n, t) => n + t.price * t.quantity, 0)
  return { nev: "purchase", tetelek, value, tranzakcio }
}
