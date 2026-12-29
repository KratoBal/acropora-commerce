"use server"

import { sdk } from "@lib/config"
import { DEFAULT_LOCALE, type Locale } from "@lib/i18n/locale"

/**
 * The dictionary key of each delivery option (`GET /store/shipping-option-names`); empty when the shop cannot say, and on the
 * Hungarian pages, which show the shop's own names.
 */
export const retrieveModSzovegKulcsok = async (
  locale: Locale,
): Promise<Record<string, string>> => {
  if (locale === DEFAULT_LOCALE) return {}
  return (
    sdk.client
      .fetch<{ text_keys?: Record<string, string> }>(
        "/store/shipping-option-names",
        { method: "GET", next: { revalidate: 300 } },
      )
      .then((valasz) => valasz.text_keys ?? {})
      // the method keeps the shop's own name then: never a broken page for a label
      .catch(() => ({}))
  )
}
