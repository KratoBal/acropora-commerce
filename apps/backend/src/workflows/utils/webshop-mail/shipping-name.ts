import { CUSTOMER_TEXT_CATALOG } from "../../../modules/customer-texts/catalog.generated"
import { resolveShippingOptionRoleBindings } from "../shipping-option-roles"

/**
 * THE ENGLISH NAME OF A DELIVERY METHOD, AS THE ENGLISH SHOP SHOWS IT (test shop, 2026-12-28: an English order mail said
 * "Shipping: GLS házhozszállítás"). The option in Medusa has one, Hungarian, name; the storefront translates it by the
 * option (`szallitasiSor`, `checkoutShipping.storePickup`), and the mail takes the same words. By the option's id, never
 * by its name; an option with no binding keeps its own name.
 */
const TEXT_KEY: Record<string, string> = {
  ACROPORA_SO_PICKUP: "checkoutShipping.storePickup",
  ACROPORA_SO_GLS_HOME: "checkoutShipping.modeGlsHome",
  ACROPORA_SO_GLS_POINT: "checkoutShipping.modeGlsPoint",
  ACROPORA_SO_GLS_HEAVY_HOME: "checkoutShipping.modeGlsHomeHeavy",
  ACROPORA_SO_GLS_HEAVY_POINT: "checkoutShipping.modeGlsPointHeavy",
  ACROPORA_SO_MPL_HOME: "checkoutShipping.modeMplHome",
  ACROPORA_SO_MPL_POSTAPONT: "checkoutShipping.modeMplPostapont",
  ACROPORA_SO_MPL_LOCKER: "checkoutShipping.modeMplLocker",
}

/** The storefront writes this one as the carrier's mark, in both languages. */
const SAME_IN_EVERY_LANGUAGE: Record<string, string> = { ACROPORA_SO_FOXPOST: "FOXPOST" }

/**
 * THE DICTIONARY KEY OF EACH BOUND DELIVERY OPTION, by the option's id: the storefront's order pages name the method from their
 * own dictionary with it, so they say what the delivery step said (card acf45cd3). Foxpost has no key: see `shippingFixedNames`.
 */
export const shippingTextKeys = (env: NodeJS.ProcessEnv = process.env): Record<string, string> =>
  Object.fromEntries(
    resolveShippingOptionRoleBindings(env).flatMap((row) => (TEXT_KEY[row.env] ? [[row.id, TEXT_KEY[row.env]]] : []))
  )

/**
 * The bound options whose name in another language is not a dictionary text: the carrier's mark. Without this an English order
 * page kept the option's Hungarian "Foxpost csomagpont".
 */
export const shippingFixedNames = (env: NodeJS.ProcessEnv = process.env): Record<string, string> =>
  Object.fromEntries(
    resolveShippingOptionRoleBindings(env).flatMap((row) =>
      SAME_IN_EVERY_LANGUAGE[row.env] ? [[row.id, SAME_IN_EVERY_LANGUAGE[row.env]]] : []
    )
  )

export const englishShippingName = (
  method: { name?: unknown; shipping_option_id?: unknown } | null | undefined,
  env: NodeJS.ProcessEnv = process.env
): string => {
  const own = String(method?.name ?? "")
  const binding = resolveShippingOptionRoleBindings(env).find((row) => row.id === method?.shipping_option_id)
  if (!binding) return own
  const key = TEXT_KEY[binding.env]
  return SAME_IN_EVERY_LANGUAGE[binding.env] ?? CUSTOMER_TEXT_CATALOG.find((text) => text.key === key)?.en ?? own
}
