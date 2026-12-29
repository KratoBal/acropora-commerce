"use server"

import { sdk } from "@lib/config"
import { alapValtozatNevNelkul } from "@lib/data/alap-valtozat"
import type { UzletiAllapot } from "@lib/util/rendelesek"
import medusaError from "@lib/util/medusa-error"
import { RENDELES_MEGTEKINTES_FEJLEC } from "@lib/util/rendeles-megtekintes"
import {
  getAuthHeaders,
  getCacheOptions,
  getRendelesMegtekintes,
} from "./cookies"
import { HttpTypes } from "@medusajs/types"

export const retrieveOrder = async (id: string) => {
  // A hatter a rendelest csak a tulajdonosnak vagy a leadaskor kapott alairt
  // megtekintesi sutivel adja ki (audit A6b): a sutit a kirakat szervere tovabbitja.
  const megtekintes = await getRendelesMegtekintes()
  const headers = {
    ...(await getAuthHeaders()),
    ...(megtekintes ? { [RENDELES_MEGTEKINTES_FEJLEC]: megtekintes } : {}),
  }

  const next = {
    ...(await getCacheOptions("orders")),
  }

  return sdk.client
    .fetch<HttpTypes.StoreOrderResponse>(`/store/orders/${id}`, {
      method: "GET",
      query: {
        fields:
          "*payment_collections.payments,*payment_collections.payment_sessions,*items,*items.metadata,*items.variant,*items.product,*shipping_address,*billing_address,*shipping_methods,+metadata,+customer_id",
      },
      headers,
      next,
      cache: "force-cache",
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

  const next = {
    ...(await getCacheOptions("orders")),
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
      next,
      cache: "force-cache",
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

/**
 * AZ ATVETELI KERELEM HIBAJA KOD (2026-11-03): a muvelet nem tudja, milyen
 * nyelven ir, ezert KODOT ad (a komponens fordit, `account.orders.transfer.*`),
 * es a szerver nyers, angol szovege nem megy ki a vevo ele.
 */
export type AtvetelHibaKod = "order_id_required" | "generic"

export const createTransferRequest = async (
  state: {
    success: boolean
    error: AtvetelHibaKod | null
    order: HttpTypes.StoreOrder | null
  },
  formData: FormData,
): Promise<{
  success: boolean
  error: AtvetelHibaKod | null
  order: HttpTypes.StoreOrder | null
}> => {
  const id = formData.get("order_id") as string

  if (!id) {
    return { success: false, error: "order_id_required", order: null }
  }

  const headers = await getAuthHeaders()

  return await sdk.store.order
    .requestTransfer(
      id,
      {},
      {
        fields: "id, email",
      },
      headers,
    )
    .then(({ order }) => ({ success: true, error: null, order }))
    .catch(() => ({ success: false, error: "generic" as const, order: null }))
}

export const acceptTransferRequest = async (id: string, token: string) => {
  const headers = await getAuthHeaders()

  return await sdk.store.order
    .acceptTransfer(id, { token }, {}, headers)
    .then(({ order }) => ({ success: true, error: null, order }))
    .catch((err) => ({ success: false, error: err.message, order: null }))
}

export const declineTransferRequest = async (id: string, token: string) => {
  const headers = await getAuthHeaders()

  return await sdk.store.order
    .declineTransfer(id, { token }, {}, headers)
    .then(({ order }) => ({ success: true, error: null, order }))
    .catch((err) => ({ success: false, error: err.message, order: null }))
}
