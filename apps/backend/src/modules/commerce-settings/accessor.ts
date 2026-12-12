import { MedusaError } from "@medusajs/framework/utils"

import {
  COMMERCE_SETTING_DEFINITIONS,
  CommerceSettingKey,
  FREE_SHIPPING_THRESHOLD_FOXPOST_SETTING_KEY,
  FREE_SHIPPING_THRESHOLD_GLS_SETTING_KEY,
  FREE_SHIPPING_THRESHOLD_MPL_SETTING_KEY,
  GIFT_CARD_AMOUNT_MAX_SETTING_KEY,
  GIFT_CARD_AMOUNT_MIN_SETTING_KEY,
  SHIPPING_FOXPOST_SETTING_KEY,
  SHIPPING_MPL_HOME_SETTING_KEY,
  SHIPPING_MPL_LOCKER_SETTING_KEY,
  SHIPPING_MPL_POSTAPONT_SETTING_KEY,
  SHIPPING_GLS_HEAVY_SETTING_KEY,
  SHIPPING_GLS_NORMAL_SETTING_KEY,
} from "./definitions"

type CommerceSettingRow = {
  key: string
  value: unknown
}

export type CommerceSettingsService = {
  listCommerceSettings: (
    filters: { key: string },
    config: { take: number }
  ) => Promise<CommerceSettingRow[]>
}

/**
 * Reads and validates one setting. Missing rows use an approved default only;
 * carrier prices intentionally fail until the business configures them.
 */
export const getCommerceSettingValue = async (
  service: CommerceSettingsService,
  key: CommerceSettingKey
): Promise<number> => {
  const [setting] = await service.listCommerceSettings({ key }, { take: 1 })
  const definition = COMMERCE_SETTING_DEFINITIONS[key]

  if (setting) {
    return definition.normalize(setting.value)
  }

  if (definition.defaultValue !== undefined) {
    return definition.defaultValue
  }

  throw new MedusaError(
    MedusaError.Types.INVALID_DATA,
    `${key} must be configured before shipping pricing can run`
  )
}

export type ShippingPricingSettings = {
  shipping_gls_normal_huf: number
  shipping_gls_heavy_huf: number
  shipping_foxpost_huf: number
  free_shipping_threshold_gls_huf: number
  free_shipping_threshold_foxpost_huf: number
  /** MPL (card 0588e52b): placeholders until Balázs decides; null = not set (optional, unlike the GLS and Foxpost prices) */
  shipping_mpl_home_huf?: number | null
  shipping_mpl_postapont_huf?: number | null
  shipping_mpl_locker_huf?: number | null
  free_shipping_threshold_mpl_huf?: number | null
}

/** A setting the shop runs without (the MPL placeholders): its value, or null when no row is stored and there is no default. */
export const getOptionalCommerceSettingValue = async (
  service: CommerceSettingsService,
  key: CommerceSettingKey
): Promise<number | null> => {
  const [setting] = await service.listCommerceSettings({ key }, { take: 1 })
  if (setting) {
    return COMMERCE_SETTING_DEFINITIONS[key].normalize(setting.value)
  }
  return COMMERCE_SETTING_DEFINITIONS[key].defaultValue ?? null
}

/** Reads all values required by the future calculated-price provider. */
export const getShippingPricingSettings = async (
  service: CommerceSettingsService
): Promise<ShippingPricingSettings> => {
  const [glsNormal, glsHeavy, foxpost, freeGls, freeFoxpost, mplHome, mplPostapont, mplLocker, freeMpl] =
    await Promise.all([
      getCommerceSettingValue(service, SHIPPING_GLS_NORMAL_SETTING_KEY),
      getCommerceSettingValue(service, SHIPPING_GLS_HEAVY_SETTING_KEY),
      getCommerceSettingValue(service, SHIPPING_FOXPOST_SETTING_KEY),
      getCommerceSettingValue(service, FREE_SHIPPING_THRESHOLD_GLS_SETTING_KEY),
      getCommerceSettingValue(
        service,
        FREE_SHIPPING_THRESHOLD_FOXPOST_SETTING_KEY
      ),
      getOptionalCommerceSettingValue(service, SHIPPING_MPL_HOME_SETTING_KEY),
      getOptionalCommerceSettingValue(service, SHIPPING_MPL_POSTAPONT_SETTING_KEY),
      getOptionalCommerceSettingValue(service, SHIPPING_MPL_LOCKER_SETTING_KEY),
      getOptionalCommerceSettingValue(service, FREE_SHIPPING_THRESHOLD_MPL_SETTING_KEY),
    ])

  return {
    shipping_gls_normal_huf: glsNormal,
    shipping_gls_heavy_huf: glsHeavy,
    shipping_foxpost_huf: foxpost,
    free_shipping_threshold_gls_huf: freeGls,
    free_shipping_threshold_foxpost_huf: freeFoxpost,
    shipping_mpl_home_huf: mplHome,
    shipping_mpl_postapont_huf: mplPostapont,
    shipping_mpl_locker_huf: mplLocker,
    free_shipping_threshold_mpl_huf: freeMpl,
  }
}

/** The free amount's limits of a gift card (card fc2b3d19), from the Admin or their defaults. */
export const getGiftCardAmountLimits = async (
  service: CommerceSettingsService
): Promise<{ minHuf: number; maxHuf: number }> => {
  const [minHuf, maxHuf] = await Promise.all([
    getCommerceSettingValue(service, GIFT_CARD_AMOUNT_MIN_SETTING_KEY),
    getCommerceSettingValue(service, GIFT_CARD_AMOUNT_MAX_SETTING_KEY),
  ])
  return { minHuf, maxHuf }
}
