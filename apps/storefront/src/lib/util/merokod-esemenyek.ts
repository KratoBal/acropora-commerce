/**
 * THE E-COMMERCE EVENTS OF THE MEASUREMENT TOOLS (card dc8cabd2 continued; acrobot 71656, Balázs 2026-12-13 18:45 UTC): view_item, add_to_cart, begin_checkout, purchase.
 * The pages only SAY what happened (`merokodEsemeny`, a window event); the one place that may send anything is `modules/suti/merokodok.tsx`, on the SAME consent gate as
 * the page views: without the visitor's decision not a single call to gtag or fbq leaves, and a withdrawn consent stops them. This file holds the pure parts: the
 * event's shape, its cleaning, and the payloads of each tool.
 *
 * Meta's `eventID` is on EVERY event (the purchase's is the order number), so a later server-side Conversions API that sends the same event with the same id is not counted
 * twice (the double counting of the old UNAS shop is a mistake we do not repeat, memory 374). GA4 gets its own `transaction_id` (the order number).
 */
export const MEROKOD_ESEMENY = "acropora:merokod"

export type Tetel = {
  id: string
  name: string
  /** The unit price, whole forints. */
  price: number
  quantity: number
  category?: string | null
  brand?: string | null
}

export type MerokodEsemeny = {
  nev: "view_item" | "add_to_cart" | "begin_checkout" | "purchase"
  tetelek: Tetel[]
  /** The value of the event, whole forints. */
  value: number
  /** Purchase only: the order number the shop shows the buyer (also the Meta `eventID`). */
  tranzakcio?: string
}

const LEGFELJEBB_TETEL = 50
const rovid = (x: unknown, max: number): string =>
  typeof x === "string" ? x.trim().slice(0, max) : ""
const szam = (x: unknown): number | null =>
  typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.round(x) : null

/** The event as the senders may use it, or `null` when it is not a usable one (never a half-filled event to a measurement tool). */
export function tisztaEsemeny(e: unknown): MerokodEsemeny | null {
  const x = (e ?? {}) as Partial<MerokodEsemeny>
  if (
    x.nev !== "view_item" &&
    x.nev !== "add_to_cart" &&
    x.nev !== "begin_checkout" &&
    x.nev !== "purchase"
  )
    return null
  if (!Array.isArray(x.tetelek) || x.tetelek.length === 0) return null
  const tetelek: Tetel[] = []
  for (const t of x.tetelek.slice(0, LEGFELJEBB_TETEL)) {
    const id = rovid(t?.id, 100)
    const name = rovid(t?.name, 200)
    const price = szam(t?.price)
    const quantity = szam(t?.quantity)
    if (!id || !name || price === null || quantity === null || quantity < 1)
      continue
    tetelek.push({
      id,
      name,
      price,
      quantity,
      category: rovid(t?.category, 100) || null,
      brand: rovid(t?.brand, 100) || null,
    })
  }
  if (tetelek.length === 0) return null
  const value = szam(x.value)
  if (value === null) return null
  if (x.nev === "purchase") {
    const tranzakcio = rovid(x.tranzakcio, 100)
    if (!tranzakcio) return null
    return { nev: x.nev, tetelek, value, tranzakcio }
  }
  return { nev: x.nev, tetelek, value }
}

/** Says an event happened; nothing is sent here (see the module doc). Server render and a missing window do nothing. */
export function merokodEsemeny(e: MerokodEsemeny): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(MEROKOD_ESEMENY, { detail: e }))
}

const gaTetel = (t: Tetel) => ({
  item_id: t.id,
  item_name: t.name,
  price: t.price,
  quantity: t.quantity,
  ...(t.category ? { item_category: t.category } : {}),
  ...(t.brand ? { item_brand: t.brand } : {}),
})

/** The parameters of a GA4 / Google Ads `gtag("event", name, params)` call (without `send_to`, which the sender adds). */
export function gtagParameterek(e: MerokodEsemeny): Record<string, unknown> {
  return {
    currency: "HUF",
    value: e.value,
    items: e.tetelek.map(gaTetel),
    ...(e.nev === "purchase" ? { transaction_id: e.tranzakcio } : {}),
  }
}

const META_NEV = {
  view_item: "ViewContent",
  add_to_cart: "AddToCart",
  begin_checkout: "InitiateCheckout",
  purchase: "Purchase",
} as const

/** The `fbq("track", name, params, { eventID })` call of an event; `azonosito` is the unique part for the events that have no order number. */
export function metaHivas(
  e: MerokodEsemeny,
  azonosito: string,
): {
  nev: (typeof META_NEV)[MerokodEsemeny["nev"]]
  parameterek: Record<string, unknown>
  eventID: string
} {
  return {
    nev: META_NEV[e.nev],
    parameterek: {
      currency: "HUF",
      value: e.value,
      content_type: "product",
      content_ids: e.tetelek.map((t) => t.id),
      contents: e.tetelek.map((t) => ({
        id: t.id,
        quantity: t.quantity,
        item_price: t.price,
      })),
      num_items: e.tetelek.reduce((n, t) => n + t.quantity, 0),
      ...(e.tetelek.length === 1 ? { content_name: e.tetelek[0]!.name } : {}),
    },
    eventID: e.nev === "purchase" ? e.tranzakcio! : `${e.nev}-${azonosito}`,
  }
}
