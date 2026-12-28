import type { RemoteQueryFunction } from "@medusajs/framework/types"

import type { ShippingOptionRole } from "./shipping-eligibility"
import {
  resolveShippingOptionRoleBindings,
  type ShippingOptionRoleBinding,
} from "./shipping-option-roles"

/**
 * WHICH SHIPPING OPTIONS THE SHOP OFFERS NOW (task commerce-vevoi-szovegek-nyitas). The binding table says which option plays which role; it does not know that an
 * option was SWITCHED OFF in the Admin. The checkout does: Medusa lists an option only when its `enabled_in_store` rule holds for "true". Every page that names a
 * carrier outside the checkout (the product page, the Fizetes and the Szallitas page, the home page, the chat's facts) asked the table alone, and would have gone on
 * advertising a carrier nobody can choose. They ask here instead, and this reads the same rule the checkout is filtered by.
 *
 * Offered: bound in this environment, present in the database, and not switched off. The shipping_class rule is NOT looked at: that depends on the cart, and
 * `allowedRolesFor` already answers it.
 */
const ENABLED_IN_STORE = "enabled_in_store"

type OptionRow = {
  id: string
  rules?: ({ attribute: string; operator: string; value: unknown } | null)[] | null
}

/** Medusa's own reading (`isContextValid`): no rule means shown; the Admin's switch writes `eq "true"` or `eq "false"`. Any other rule on it is not a yes. */
export const shownInStore = (option: OptionRow): boolean =>
  (option.rules ?? []).every(
    (rule) => rule?.attribute !== ENABLED_IN_STORE || (rule.operator === "eq" && rule.value === "true")
  )

export const offeredBindings = (
  options: readonly OptionRow[],
  env: NodeJS.ProcessEnv = process.env
): ShippingOptionRoleBinding[] => {
  const shown = new Set(options.filter(shownInStore).map((option) => option.id))
  return resolveShippingOptionRoleBindings(env).filter((binding) => shown.has(binding.id))
}

/** A failed read throws: "nothing is offered" and "could not look" are different answers, and the caller decides what the second one means on its page. */
export const loadOfferedBindings = async (
  query: Pick<RemoteQueryFunction, "graph">,
  env: NodeJS.ProcessEnv = process.env
): Promise<ShippingOptionRoleBinding[]> => {
  const { data } = await query.graph({
    entity: "shipping_option",
    filters: { id: resolveShippingOptionRoleBindings(env).map((binding) => binding.id) },
    fields: ["id", "rules.attribute", "rules.operator", "rules.value"],
  })
  return offeredBindings(data as unknown as OptionRow[], env)
}

export const rolesOf = (bindings: readonly ShippingOptionRoleBinding[]): Set<ShippingOptionRole> =>
  new Set(bindings.map((binding) => binding.role))

/** The option's name over the wire, one per binding ("GLS_HOME", "GLS_POINT", "FOXPOST"): the role alone cannot tell the GLS courier from the GLS point. */
export const modeOf = (binding: ShippingOptionRoleBinding): string => binding.env.replace(/^ACROPORA_SO_/, "")
