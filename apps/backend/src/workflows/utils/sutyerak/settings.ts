import type { MedusaContainer } from "@medusajs/framework/types"

import { COMMERCE_SETTINGS_MODULE } from "../../../modules/commerce-settings"
import { type CommerceSettingsService, getCommerceSettingValue } from "../../../modules/commerce-settings/accessor"
import {
  SUTYERAK_ADDRESS_DAILY_SETTING_KEY,
  SUTYERAK_CUSTOMER_DAILY_SETTING_KEY,
  SUTYERAK_CUSTOMERS_DAILY_SETTING_KEY,
  SUTYERAK_ENABLED_SETTING_KEY,
  SUTYERAK_GUEST_DAYS_SETTING_KEY,
  SUTYERAK_GUEST_QUESTIONS_SETTING_KEY,
  SUTYERAK_GUESTS_DAILY_SETTING_KEY,
} from "../../../modules/commerce-settings/definitions"
import { type AiConfig, sutyerakAiConfig } from "./ask-ai"
import { sutyerakSecret } from "./storefront-signature"

export type SutyerakLimits = {
  guestQuestions: number
  guestDays: number
  addressDaily: number
  guestsDaily: number
  customerDaily: number
  customersDaily: number
}

/**
 * The AI's address when the chat is ON, else null: the Admin's switch, the AI's address and token, and the storefront's secret are all needed. A settings read that fails
 * is OFF too: the switch is what the owner stops the cost with, so an unreadable one does not count as on.
 */
export const sutyerakWhenOn = async (scope: Pick<MedusaContainer, "resolve">): Promise<AiConfig | null> => {
  const config = sutyerakAiConfig()
  if (!config || !sutyerakSecret()) return null
  const service = scope.resolve(COMMERCE_SETTINGS_MODULE) as CommerceSettingsService
  const on = await getCommerceSettingValue(service, SUTYERAK_ENABLED_SETTING_KEY).catch(() => 0)
  return on === 1 ? config : null
}

export const sutyerakLimits = async (scope: Pick<MedusaContainer, "resolve">): Promise<SutyerakLimits> => {
  const service = scope.resolve(COMMERCE_SETTINGS_MODULE) as CommerceSettingsService
  const [guestQuestions, guestDays, addressDaily, guestsDaily, customerDaily, customersDaily] = await Promise.all([
    getCommerceSettingValue(service, SUTYERAK_GUEST_QUESTIONS_SETTING_KEY),
    getCommerceSettingValue(service, SUTYERAK_GUEST_DAYS_SETTING_KEY),
    getCommerceSettingValue(service, SUTYERAK_ADDRESS_DAILY_SETTING_KEY),
    getCommerceSettingValue(service, SUTYERAK_GUESTS_DAILY_SETTING_KEY),
    getCommerceSettingValue(service, SUTYERAK_CUSTOMER_DAILY_SETTING_KEY),
    getCommerceSettingValue(service, SUTYERAK_CUSTOMERS_DAILY_SETTING_KEY),
  ])
  return { guestQuestions, guestDays, addressDaily, guestsDaily, customerDaily, customersDaily }
}
