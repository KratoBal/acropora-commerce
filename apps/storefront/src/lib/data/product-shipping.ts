import { sdk } from "@lib/config"

/** The shipping roles the backend names (`workflows/utils/shipping-eligibility.ts`); only the delivery ones come over the wire. */
export type ProductShippingRole =
  | "GLS_NORMAL"
  | "GLS_HEAVY"
  | "FOXPOST"
  | "MPL_HOME"
  | "MPL_POSTAPONT"
  | "MPL_LOCKER"

export type ProductShippingLine = {
  role: ProductShippingRole
  amount_huf: number
  free_from_huf: number | null
}

const ROLES: readonly string[] = [
  "GLS_NORMAL",
  "GLS_HEAVY",
  "FOXPOST",
  "MPL_HOME",
  "MPL_POSTAPONT",
  "MPL_LOCKER",
]

const wholeHuf = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0

/**
 * THE SHIPPING FEES OF ONE PRODUCT, WITHOUT A CART (card eedb3e4e): `/store/product-shipping`, which reads the same
 * settings and the same functions the checkout prices with. A line that does not have the agreed shape is dropped, an
 * answer that is not an object (or any failure) is `null`: a missing line on a product page is a missing sentence, never an
 * error, and nothing here may invent a number. Cached for five minutes like the page itself.
 */
export async function productShipping(
  productId: string,
): Promise<ProductShippingLine[] | null> {
  if (!productId) return null
  try {
    const answer = await sdk.client.fetch<unknown>(
      `/store/product-shipping?product_id=${encodeURIComponent(productId)}`,
      { method: "GET", next: { revalidate: 300 } },
    )
    return shippingLinesOf(answer)
  } catch {
    return null
  }
}

/**
 * THE SHIPPING LINES AND THE GOODS TOTAL OF A CART (`/store/shipping-lines`), for the cart page's free-shipping bar: the same lines `productShipping`
 * reads, by the same backend function, asked with the class the shop gave the cart, and with the cart id so that the answer carries the goods total
 * the courier price is compared to the threshold with (`goods_total_huf`: the backend's own `calculateGoodsTotal`, fee lines and the pickup order's
 * lines left out). The storefront computes no total of its own. Failure or a malformed answer is `null`; a total that is not a whole number of forints
 * is `null` too (the bar is then not drawn); nothing here invents a number.
 */
export async function kosarSzallitasiSorok(
  shippingClass: string,
  cartId: string,
): Promise<{
  sorok: ProductShippingLine[]
  arukOsszege: number | null
} | null> {
  if (!shippingClass || !cartId) return null
  try {
    const answer = await sdk.client.fetch<unknown>(
      `/store/shipping-lines?shipping_class=${encodeURIComponent(shippingClass)}&cart_id=${encodeURIComponent(cartId)}`,
      { method: "GET", cache: "no-store" },
    )
    const sorok = shippingLinesOf(answer)
    if (!sorok) return null
    const osszeg = (answer as { goods_total_huf?: unknown }).goods_total_huf
    return { sorok, arukOsszege: wholeHuf(osszeg) ? osszeg : null }
  } catch {
    return null
  }
}

/**
 * THE SHIPPING LINES OF ONE CLASS WITHOUT A CART (`/store/shipping-lines?shipping_class=`), for what every page may show: the header's free-shipping strip.
 * Same shape check, five-minute cache (the pages are ISR); failure or a malformed answer is `null` and the strip is not drawn.
 */
export async function shippingLinesOfClass(
  shippingClass: string,
): Promise<ProductShippingLine[] | null> {
  if (!shippingClass) return null
  try {
    const answer = await sdk.client.fetch<unknown>(
      `/store/shipping-lines?shipping_class=${encodeURIComponent(shippingClass)}`,
      { method: "GET", next: { revalidate: 300 } },
    )
    return shippingLinesOf(answer)
  } catch {
    return null
  }
}

/**
 * THE ANSWER OF `/store/shipping-lines` FOR ONE CLASS, WITH THE CASH-ON-DELIVERY FEE (the Fizetes page): the delivery lines (as `shippingLinesOfClass`) and `cash_on_delivery_fee_huf`, the shop's own setting.
 * A fee that is not a whole number of forints is `null` (the page then names no amount); failure or a malformed answer is `null` altogether. Nothing here invents a number.
 */
export async function szallitasiOsztalyValasz(shippingClass: string): Promise<{
  sorok: ProductShippingLine[]
  utanvetDijHuf: number | null
  /** The payment roles per shipping role, as the shop's rule table holds them now (`payment_roles`); `null` when absent or malformed. */
  fizetesiSzabalyok: Record<string, string[]> | null
  /** Whether the checkout offers card to a mixed cart (`mixed_cart_card`); `null` when absent or not a boolean (the page then says nothing about it). */
  vegyesKosarKartya: boolean | null
  /** The options the checkout really lists, one by one (`offered_modes`: "GLS_HOME", "GLS_POINT", "FOXPOST"); `null` when absent or malformed (an older backend). */
  kinaltModok: string[] | null
} | null> {
  if (!shippingClass) return null
  try {
    const answer = await sdk.client.fetch<unknown>(
      `/store/shipping-lines?shipping_class=${encodeURIComponent(shippingClass)}`,
      { method: "GET", next: { revalidate: 300 } },
    )
    const sorok = shippingLinesOf(answer)
    if (!sorok) return null
    const dij = (answer as { cash_on_delivery_fee_huf?: unknown })
      .cash_on_delivery_fee_huf
    return {
      sorok,
      utanvetDijHuf: wholeHuf(dij) ? dij : null,
      fizetesiSzabalyok: fizetesiSzabalyokOf(
        (answer as { payment_roles?: unknown }).payment_roles,
      ),
      vegyesKosarKartya:
        typeof (answer as { mixed_cart_card?: unknown }).mixed_cart_card ===
        "boolean"
          ? (answer as { mixed_cart_card: boolean }).mixed_cart_card
          : null,
      kinaltModok: modokOf(
        (answer as { offered_modes?: unknown }).offered_modes,
      ),
    }
  } catch {
    return null
  }
}

const modokOf = (nyers: unknown): string[] | null =>
  Array.isArray(nyers) && nyers.every((m) => typeof m === "string")
    ? (nyers as string[])
    : null

const FIZETESI_SZEREPEK: readonly string[] = [
  "ONLINE_CARD",
  "COD",
  "PAY_AT_STORE",
  "BANK_TRANSFER",
]

/** The rule table's map (shipping role to its payment roles, in the shop's order): only known payment roles, a non-object is `null`; a shipping role with a malformed list is dropped. */
function fizetesiSzabalyokOf(nyers: unknown): Record<string, string[]> | null {
  if (typeof nyers !== "object" || nyers === null || Array.isArray(nyers))
    return null
  return Object.fromEntries(
    Object.entries(nyers as Record<string, unknown>).flatMap(
      ([szerep, lista]) =>
        Array.isArray(lista) &&
        lista.every(
          (r) => typeof r === "string" && FIZETESI_SZEREPEK.includes(r),
        )
          ? [[szerep, lista as string[]]]
          : [],
    ),
  )
}

/** The lines of an answer, each with the agreed shape or dropped; an answer that is not an object with a `lines` list is `null`. */
function shippingLinesOf(answer: unknown): ProductShippingLine[] | null {
  const lines = (answer as { lines?: unknown } | null)?.lines
  if (!Array.isArray(lines)) return null
  return lines.flatMap((line: unknown) => {
    const l = line as Partial<ProductShippingLine> | null
    return l &&
      typeof l.role === "string" &&
      ROLES.includes(l.role) &&
      wholeHuf(l.amount_huf) &&
      (l.free_from_huf === null || wholeHuf(l.free_from_huf))
      ? [
          {
            role: l.role as ProductShippingRole,
            amount_huf: l.amount_huf,
            free_from_huf: l.free_from_huf as number | null,
          },
        ]
      : []
  })
}
