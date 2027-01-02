"use server"

import { sdk } from "@lib/config"
import { HttpTypes } from "@medusajs/types"
import { getAuthHeaders, getCacheOptions } from "./cookies"

export const calculatePriceForShippingOption = async (
  optionId: string,
  cartId: string,
  data?: Record<string, unknown>,
) => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  const next = {
    ...(await getCacheOptions("fulfillment")),
  }

  const body = { cart_id: cartId, data }

  if (data) {
    body.data = data
  }

  return sdk.client
    .fetch<{ shipping_option: HttpTypes.StoreCartShippingOption }>(
      `/store/shipping-options/${optionId}/calculate`,
      {
        method: "POST",
        body,
        headers,
        next,
      },
    )
    .then(({ shipping_option }) => shipping_option)
    .catch((_e) => {
      return null
    })
}

/**
 * THE CART'S DELIVERY METHODS AS THEY STAND NOW, never from the cache. They follow the cart's items, and the items change elsewhere too:
 * a colleague corrects a telephone order's cart (measured 2027-01-02: a frozen item swapped for a dry one, and the checkout still offered
 * store pickup only). Null when the shop cannot say: then nothing is claimed.
 */
export const listCartShippingMethods = async (
  cartId: string,
): Promise<HttpTypes.StoreCartShippingOption[] | null> => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.client
    .fetch<HttpTypes.StoreShippingOptionListResponse>(
      `/store/shipping-options`,
      {
        method: "GET",
        query: { cart_id: cartId },
        headers,
        cache: "no-store",
      },
    )
    .then(({ shipping_options }) => shipping_options)
    .catch(() => null)
}
