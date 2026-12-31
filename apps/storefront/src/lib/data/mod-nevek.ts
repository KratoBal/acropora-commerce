"use server"

import { sdk } from "@lib/config"
import { DEFAULT_LOCALE, type Locale } from "@lib/i18n/locale"
import type { ModNevek } from "@lib/util/mod-nevek"

/**
 * What names each delivery option outside Hungarian (`GET /store/shipping-option-names`); empty when the shop cannot say, and on
 * the Hungarian pages, which show the shop's own names.
 */
export const retrieveModSzovegKulcsok = async (
  locale: Locale,
): Promise<ModNevek> => {
  const ures: ModNevek = { kulcsok: {}, nevek: {} }
  if (locale === DEFAULT_LOCALE) return ures
  return (
    sdk.client
      .fetch<{
        text_keys?: Record<string, string>
        fixed_names?: Record<string, string>
      }>("/store/shipping-option-names", {
        method: "GET",
        next: { revalidate: 300 },
      })
      .then((valasz) => ({
        kulcsok: valasz.text_keys ?? {},
        nevek: valasz.fixed_names ?? {},
      }))
      // the method keeps the shop's own name then: never a broken page for a label
      .catch(() => ures)
  )
}
