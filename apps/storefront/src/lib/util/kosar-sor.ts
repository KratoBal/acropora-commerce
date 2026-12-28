import { ajandekkartyaSor } from "@lib/util/ajandekkartya-vasarlas"

type KosarSor = {
  product_title?: string | null
  title?: string | null
  product_handle?: string | null
  metadata?: Record<string, unknown> | null
}

/** The name a cart line shows. A bought gift card has no product behind it, only the line's own title (card 125456f5). */
export const kosarSorNev = (sor: KosarSor): string =>
  sor.product_title || sor.title || ""

/** Where a cart line leads: its product, or the gift card page; never `/termek/null`. */
export const kosarSorCime = (sor: KosarSor): string =>
  sor.product_handle
    ? `/termek/${sor.product_handle}`
    : ajandekkartyaSor(sor)
      ? "/ajandekkartya"
      : "/store"
