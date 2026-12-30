import { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  batchShippingOptionRulesWorkflow,
  createShippingOptionsWorkflow,
  updateShippingOptionsWorkflow,
} from "@medusajs/medusa/core-flows"

import {
  getShippingPricingSettings,
  ShippingPricingSettings,
} from "../modules/commerce-settings/accessor"
import { COMMERCE_SETTINGS_MODULE } from "../modules/commerce-settings"
import {
  ENABLED_IN_STORE_ATTRIBUTE,
  SHIPPING_CLASS_RULE_ATTRIBUTE,
  ShippingOptionRole,
  ruleForRole,
} from "../workflows/utils/shipping-eligibility"
import {
  SHIPPING_OPTION_ROLE_BINDINGS,
  ShippingOptionRoleBinding,
  resolveShippingOptionRoleBindings,
} from "../workflows/utils/shipping-option-roles"

/**
 * THE THREE MPL SHIPPING OPTIONS (card 0588e52b; acrobot 71069), IN TWO STEPS, because an option the shop cannot price (id not
 * bound, or placeholder price unset) must never be listed: it is offered with no price, refuses to be chosen, and a cart that
 * already holds it fails every refresh until the option is hidden. The other options stay priceable (the store prices each on
 * its own; measured on Medusa 2.24.2, card 521074c5). DRY RUN BY DEFAULT; `apply` writes.
 *
 *   npx medusa exec ./src/scripts/create-mpl-shipping-options.ts create [apply]
 *     Creates the missing MPL options HIDDEN from the store (`enabled_in_store` = "false"), in the GLS home delivery's zone and profile,
 *     with its provider, and prints the three ACROPORA_SO_MPL_* lines for the backend's environment.
 *
 *   then: the lines into the environment, the backend restarted, the prices set in the Admin (placeholders until Balázs decides),
 *   `configure-shipping-rules.ts apply` for the shipping_class rules
 *
 *   npx medusa exec ./src/scripts/create-mpl-shipping-options.ts enable [apply]
 *     Shows an MPL option in the store only when all three hold: its id is bound here, its price is set, its shipping_class rule is
 *     the role's. Otherwise it says which one is missing and leaves the option hidden.
 *
 * TEST SHOP ONLY (acrobot 71069: no live Medusa write). Nothing here reads which shop it runs on; the operator runs it there.
 */

export { ENABLED_IN_STORE_ATTRIBUTE }

/** The MPL rows of the binding table: their names, their variables, their roles. */
export const MPL_BINDINGS: ShippingOptionRoleBinding[] = SHIPPING_OPTION_ROLE_BINDINGS.filter(
  (binding) => binding.role.startsWith("MPL_"),
)

const MPL_PRICE_KEY: Partial<Record<ShippingOptionRole, keyof ShippingPricingSettings>> = {
  MPL_HOME: "shipping_mpl_home_huf",
  MPL_POSTAPONT: "shipping_mpl_postapont_huf",
  MPL_LOCKER: "shipping_mpl_locker_huf",
}

type Rule = { id?: string; attribute: string; operator: string; value: unknown }
export type ExistingOption = { id: string; name: string; rules?: Rule[] | null }

/** The MPL options to create: those the shop has no option of that name for. */
export const planMplCreate = (existing: ExistingOption[]): ShippingOptionRoleBinding[] => {
  const names = new Set(existing.map((option) => option.name))
  return MPL_BINDINGS.filter((binding) => !names.has(binding.name))
}

const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(Array.isArray(a) ? [...a].sort() : a) ===
  JSON.stringify(Array.isArray(b) ? [...b].sort() : b)

export type EnableStep =
  | { name: string; action: "enable"; option_id: string; rule_id: string | null }
  | { name: string; action: "ok"; option_id: string }
  | { name: string; action: "blocked"; reason: string }

/**
 * What `enable` does with each MPL option. BLOCKED, with its reason, unless all three hold; "ok" when it is shown already.
 * The three are the three ways such an option would break or mislead the checkout: not bound (the provider refuses its id), no
 * price (the provider refuses to price it), no shipping_class rule (a heavy cart would be offered MPL, Balázs's open decision).
 */
export const planMplEnable = ({
  existing,
  env,
  settings,
}: {
  existing: ExistingOption[]
  env: NodeJS.ProcessEnv
  settings: ShippingPricingSettings
}): EnableStep[] => {
  const bound = new Map(resolveShippingOptionRoleBindings(env).map((b) => [b.env, b.id]))
  return MPL_BINDINGS.map((binding): EnableStep => {
    const option = existing.find((candidate) => candidate.name === binding.name)
    if (!option) return { name: binding.name, action: "blocked", reason: "no such option yet (run create first)" }
    if (bound.get(binding.env) !== option.id)
      return {
        name: binding.name,
        action: "blocked",
        reason: `${binding.env} is not ${option.id} in this environment`,
      }
    const priceKey = MPL_PRICE_KEY[binding.role]!
    const price = settings[priceKey]
    if (price === null || price === undefined)
      return { name: binding.name, action: "blocked", reason: `${priceKey} is not set (Admin, placeholder)` }
    const desired = ruleForRole(binding.role)
    const classRule = (option.rules ?? []).find((rule) => rule.attribute === SHIPPING_CLASS_RULE_ATTRIBUTE)
    if (!classRule || classRule.operator !== desired.operator || !sameValue(classRule.value, desired.value))
      return {
        name: binding.name,
        action: "blocked",
        reason: "its shipping_class rule is missing or not the role's (configure-shipping-rules.ts apply)",
      }
    const shown = (option.rules ?? []).find((rule) => rule.attribute === ENABLED_IN_STORE_ATTRIBUTE)
    if (shown && shown.value === "true") return { name: binding.name, action: "ok", option_id: option.id }
    return { name: binding.name, action: "enable", option_id: option.id, rule_id: shown?.id ?? null }
  })
}

export default async function createMplShippingOptions({ container, args }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const words = args ?? []
  const apply = words.includes("apply") || words.includes("--apply")
  const mode = words.includes("enable") ? "enable" : words.includes("create") ? "create" : null

  if (!mode) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Say which step: create or enable (and apply to write)")
  }

  const existing = (await fulfillment.listShippingOptions(
    { name: MPL_BINDINGS.map((binding) => binding.name) },
    { relations: ["rules"] },
  )) as unknown as ExistingOption[]

  if (mode === "create") {
    const missing = planMplCreate(existing)
    for (const option of existing) logger.info(`EXISTS   ${option.name} (${option.id})`)
    for (const binding of missing) logger.info(`CREATE   ${binding.name}, hidden from the store`)

    if (missing.length && !apply) {
      logger.info("DRY RUN. Nothing was changed. Re-run with apply to create.")
      return
    }

    if (missing.length) {
      // the GLS home delivery's zone, profile and provider: the MPL options sit next to it ("a GLS/Foxpost mintájára")
      const glsHome = resolveShippingOptionRoleBindings().find((b) => b.env === "ACROPORA_SO_GLS_HOME")!
      const template = (await fulfillment.retrieveShippingOption(glsHome.id)) as unknown as {
        service_zone_id: string
        shipping_profile_id: string
        provider_id: string
      }

      for (const binding of missing) {
        const { result } = await createShippingOptionsWorkflow(container).run({
          input: [
            {
              name: binding.name,
              service_zone_id: template.service_zone_id,
              shipping_profile_id: template.shipping_profile_id,
              price_type: "calculated" as const,
              provider_id: template.provider_id,
              type: { label: binding.name, description: binding.name, code: binding.env },
              rules: [
                { attribute: ENABLED_IN_STORE_ATTRIBUTE, operator: "eq" as const, value: "false" },
                { attribute: "is_return", operator: "eq" as const, value: "false" },
              ],
            },
          ],
        })
        const created = result[0]
        // the calculated pricing's contract, as the seed's: the option's data.id is its own id, set once Medusa has made it
        await updateShippingOptionsWorkflow(container).run({
          input: [{ id: created.id, data: { id: created.id } }],
        })
        existing.push({ id: created.id, name: binding.name })
        logger.info(`CREATED  ${binding.name} (${created.id}), hidden from the store`)
      }
    }

    logger.info("--- into the backend's environment, then restart it ---")
    for (const binding of MPL_BINDINGS) {
      const option = existing.find((candidate) => candidate.name === binding.name)
      if (option) logger.info(`${binding.env}=${option.id}`)
    }
    return
  }

  const settings = await getShippingPricingSettings(container.resolve(COMMERCE_SETTINGS_MODULE))
  const steps = planMplEnable({ existing, env: process.env, settings })
  for (const step of steps) {
    if (step.action === "blocked") logger.warn(`BLOCKED  ${step.name}: ${step.reason}`)
    else if (step.action === "ok") logger.info(`OK       ${step.name}: shown already`)
    else logger.info(`ENABLE   ${step.name} (${step.option_id})`)
  }

  const toEnable = steps.filter((step): step is Extract<EnableStep, { action: "enable" }> => step.action === "enable")
  if (!toEnable.length) {
    logger.info("Nothing to enable.")
    return
  }
  if (!apply) {
    logger.info("DRY RUN. Nothing was changed. Re-run with apply to enable.")
    return
  }

  // only the enabled_in_store rule is touched, as configure-shipping-rules.ts touches only its own (updating the option would
  // replace its whole rules array)
  await batchShippingOptionRulesWorkflow(container).run({
    input: {
      create: toEnable
        .filter((step) => !step.rule_id)
        .map((step) => ({
          shipping_option_id: step.option_id,
          attribute: ENABLED_IN_STORE_ATTRIBUTE,
          operator: "eq" as const,
          value: "true",
        })),
      update: toEnable
        .filter((step) => step.rule_id)
        .map((step) => ({
          id: step.rule_id!,
          attribute: ENABLED_IN_STORE_ATTRIBUTE,
          operator: "eq" as const,
          value: "true",
        })),
      delete: [],
    },
  })
  logger.info("Enabled.")
}
