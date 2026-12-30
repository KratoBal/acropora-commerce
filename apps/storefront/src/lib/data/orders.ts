"use server"

import { sdk } from "@lib/config"
import { alapValtozatNevNelkul } from "@lib/data/alap-valtozat"
import type { UzletiAllapot } from "@lib/util/rendelesek"
import medusaError from "@lib/util/medusa-error"
import { RENDELES_MEGTEKINTES_FEJLEC } from "@lib/util/rendeles-megtekintes"
import { getAuthHeaders, getRendelesMegtekintes } from "./cookies"
import { HttpTypes } from "@medusajs/types"

export const retrieveOrder = async (id: string) => {
  // A hatter a rendelest csak a tulajdonosnak vagy a leadaskor kapott alairt
  // megtekintesi sutivel adja ki (audit A6b): a sutit a kirakat szervere tovabbitja.
  const megtekintes = await getRendelesMegtekintes()
  const headers = {
    ...(await getAuthHeaders()),
    ...(megtekintes ? { [RENDELES_MEGTEKINTES_FEJLEC]: megtekintes } : {}),
  }

  return sdk.client
    .fetch<HttpTypes.StoreOrderResponse>(`/store/orders/${id}`, {
      method: "GET",
      query: {
        fields:
          "*payment_collections.payments,*payment_collections.payment_sessions,*items,*items.metadata,*items.variant,*items.product,*shipping_address,*billing_address,*shipping_methods,+metadata,+customer_id",
      },
      headers,
      // no-store: an order changes in the shop's admin and in the OS, and nothing tells the storefront (card a789a6e6)
      cache: "no-store",
    })
    .then(async ({ order }) => {
      if (!order?.items?.length) return order
      const [items] = await alapValtozatNevNelkul([order.items])
      return { ...order, items }
    })
    .catch((err) => medusaError(err))
}

export const listOrders = async (
  limit: number = 10,
  offset: number = 0,
  filters?: Record<string, unknown>,
) => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.client
    .fetch<HttpTypes.StoreOrderListResponse>(`/store/orders`, {
      method: "GET",
      query: {
        limit,
        offset,
        order: "-created_at",
        // +metadata: a P4-2 pár-hivatkozás (egy leadásból két rendelés).
        fields:
          "*items,+items.metadata,*items.variant,*items.product,+metadata,*shipping_methods",
        ...filters,
      },
      headers,
      // no-store, like retrieveOrder above
      cache: "no-store",
    })
    .then(async ({ orders }) => {
      const sorok = await alapValtozatNevNelkul(
        orders.map((order) => order.items ?? []),
      )
      return orders.map((order, i) => ({ ...order, items: sorok[i] }))
    })
    .catch((err) => medusaError(err))
}

/**
 * A BEJELENTKEZETT VEVO SAJAT RENDELESEINEK UZLETI ALLAPOTA (#410). Hiba eseten
 * ures lista: a rendelesek lapja allapot-cimke nelkul is megjelenik, es egy
 * elerhetetlen vegpont nem viszi el a rendeleseket.
 */
export const listOrderBusinessStatuses = async (): Promise<UzletiAllapot[]> => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.client
    .fetch<{ business_statuses: UzletiAllapot[] }>(
      `/store/customers/me/order-business-statuses`,
      { method: "GET", headers, cache: "no-store" },
    )
    .then(({ business_statuses }) => business_statuses ?? [])
    .catch(() => [])
}

/**
 * EGY RENDELES UZLETI ALLAPOTA (#410). Ha nincs (meg) allapota, `null`; hiba
 * eseten is `null`, hogy a reszletek lapja allapot nelkul is megjelenjen.
 */
export const retrieveOrderBusinessStatus = async (
  orderId: string,
): Promise<UzletiAllapot | null> => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.client
    .fetch<{ business_status: UzletiAllapot | null }>(
      `/store/customers/me/order-business-statuses/${encodeURIComponent(orderId)}`,
      { method: "GET", headers, cache: "no-store" },
    )
    .then(({ business_status }) => business_status ?? null)
    .catch(() => null)
}
