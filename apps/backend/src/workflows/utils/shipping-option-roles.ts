import { ShippingOptionRole } from "./shipping-eligibility"

/**
 * Which concrete shipping option plays which role.
 *
 * The mapping is by shipping option ID, never by name: display names are
 * translated and edited, ids are not. The `configure-shipping-rules` script and
 * the payment-eligibility resolver both read this one table, so they cannot
 * drift apart.
 *
 * Every id can be overridden by an environment variable, so the same code runs
 * against another environment without an edit.
 */
export type ShippingOptionRoleBinding = {
  role: ShippingOptionRole
  /** Only for logs and plan output. Never used as a decision input. */
  name: string
  id: string
  env: string
}

export const SHIPPING_OPTION_ROLE_BINDINGS: ShippingOptionRoleBinding[] = [
  {
    role: "PICKUP",
    name: "Bolti átvétel",
    id: "so_01M0K5AFG6M5PDEKCQYW2FNBQZ",
    env: "ACROPORA_SO_PICKUP",
  },
  {
    role: "GLS_NORMAL",
    name: "GLS házhozszállítás",
    id: "so_01M0K6P7P1Z9XQQANXE2FRATR7",
    env: "ACROPORA_SO_GLS_HOME",
  },
  {
    role: "GLS_NORMAL",
    name: "GLS csomagpont",
    id: "so_01M0K6W1873VS64WAPQZM7H8KH",
    env: "ACROPORA_SO_GLS_POINT",
  },
  {
    role: "GLS_HEAVY",
    name: "GLS nehézáru házhozszállítás",
    id: "so_01M0K73C9TZZV3ETP02F66HJVG",
    env: "ACROPORA_SO_GLS_HEAVY_HOME",
  },
  {
    role: "GLS_HEAVY",
    name: "GLS nehézáru csomagpont",
    id: "so_01M0K7547Z7DNE7CNA86A2FFJ6",
    env: "ACROPORA_SO_GLS_HEAVY_POINT",
  },
  {
    role: "FOXPOST",
    name: "Foxpost csomagpont",
    id: "so_01M0K783R7D71AKJXC5D0SQ1SN",
    env: "ACROPORA_SO_FOXPOST",
  },
  /*
    MPL THROUGH PACKLI (card 0588e52b): NO DEFAULT ID. The three options do not exist yet in any environment, and the start-up check
    refuses to start a shop whose bound id is missing (`verify-shipping-option-roles.ts`), so a made-up id would stop the shop. An MPL
    binding exists only where its variable names the option the environment created; without it the binding is left out
    (`resolveShippingOptionRoleBindings`), and the shop runs as before.
  */
  {
    role: "MPL_HOME",
    name: "MPL házhozszállítás",
    id: "",
    env: "ACROPORA_SO_MPL_HOME",
  },
  {
    role: "MPL_POSTAPONT",
    name: "MPL Postapont",
    id: "",
    env: "ACROPORA_SO_MPL_POSTAPONT",
  },
  {
    role: "MPL_LOCKER",
    name: "MPL csomagautomata",
    id: "",
    env: "ACROPORA_SO_MPL_LOCKER",
  },
]

/**
 * Resolves the bindings with any environment overrides applied.
 *
 * An override only counts when it names an id. A bare `??` would let an empty
 * line in an env file ("ACROPORA_SO_PICKUP=") through as an empty string:
 * dotenv parses such a key as "" rather than leaving it out (measured), and ""
 * is not nullish, so the option would be mapped to "" and quietly lose its
 * role. Nothing fails, and payment eligibility then decides on one role fewer.
 * Unmapping an option is done by removing it from the table above, never by
 * blanking a variable.
 */
export const resolveShippingOptionRoleBindings = (
  env: NodeJS.ProcessEnv = process.env
): ShippingOptionRoleBinding[] =>
  SHIPPING_OPTION_ROLE_BINDINGS.map((binding) => {
    const override = env[binding.env]?.trim()

    return { ...binding, id: override || binding.id }
  })
    // a binding with no id at all (an MPL option whose variable is unset) is not a binding: left out, not mapped to ""
    .filter((binding) => binding.id !== "")

/**
 * WHETHER A SHIPPING OPTION PLAYS THE STORE PICKUP ROLE, by its id (never by its name: names are translated and
 * edited). One rule for every reader of "is this order collected in the store": the guest order view and the signed-in
 * customer's withdrawal answer both ask it here, so they cannot disagree. A missing or empty id is not a pickup.
 */
export const isStorePickupOption = (
  optionId: unknown,
  env: NodeJS.ProcessEnv = process.env
): boolean =>
  typeof optionId === "string" &&
  optionId !== "" &&
  resolveShippingOptionRoleBindings(env).some(
    (binding) => binding.role === "PICKUP" && binding.id === optionId
  )

export const buildShippingOptionRoleMap = (
  env: NodeJS.ProcessEnv = process.env
): Map<string, ShippingOptionRole> =>
  new Map(
    resolveShippingOptionRoleBindings(env).map((binding) => [
      binding.id,
      binding.role,
    ])
  )

/**
 * THE GLS OPTIONS THAT GO TO A PICKUP POINT (P4), by their binding, not by
 * role: "GLS csomagpont" shares GLS_NORMAL with home delivery, so the role
 * alone cannot tell them apart. `heavy` limits the choice to parcel shops
 * (`glsPointAllowed`).
 */
const GLS_POINT_OPTIONS: Record<string, { heavy: boolean }> = {
  ACROPORA_SO_GLS_POINT: { heavy: false },
  ACROPORA_SO_GLS_HEAVY_POINT: { heavy: true },
}

export const glsPointOptions = (
  env: NodeJS.ProcessEnv = process.env
): { option_id: string; heavy: boolean }[] =>
  resolveShippingOptionRoleBindings(env)
    .filter((binding) => binding.env in GLS_POINT_OPTIONS)
    .map((binding) => ({
      option_id: binding.id,
      heavy: GLS_POINT_OPTIONS[binding.env].heavy,
    }))

/**
 * THE GLS HOME-DELIVERY OPTIONS, by binding (the GLS prompt, point 2): the
 * checkout shows them with GLS's own logo and words, and the role alone cannot
 * tell them from the point options.
 */
const GLS_HOME_OPTIONS: Record<string, { heavy: boolean }> = {
  ACROPORA_SO_GLS_HOME: { heavy: false },
  ACROPORA_SO_GLS_HEAVY_HOME: { heavy: true },
}

export const glsHomeOptions = (
  env: NodeJS.ProcessEnv = process.env
): { option_id: string; heavy: boolean }[] =>
  resolveShippingOptionRoleBindings(env)
    .filter((binding) => binding.env in GLS_HOME_OPTIONS)
    .map((binding) => ({
      option_id: binding.id,
      heavy: GLS_HOME_OPTIONS[binding.env].heavy,
    }))

export const glsPointOptionOf = (
  optionId: string,
  env: NodeJS.ProcessEnv = process.env
): { heavy: boolean } | null => {
  const found = glsPointOptions(env).find((o) => o.option_id === optionId)
  return found ? { heavy: found.heavy } : null
}


/**
 * THE MPL OPTIONS THAT GO TO A POINT (card 0588e52b), by binding: a Postapont or a parcel locker. Only the bound ones (an MPL option
 * whose variable is unset does not exist here).
 */
const MPL_POINT_OPTIONS: Record<string, { kind: "postapont" | "locker" }> = {
  ACROPORA_SO_MPL_POSTAPONT: { kind: "postapont" },
  ACROPORA_SO_MPL_LOCKER: { kind: "locker" },
}

export const mplPointOptions = (
  env: NodeJS.ProcessEnv = process.env
): { option_id: string; kind: "postapont" | "locker" }[] =>
  resolveShippingOptionRoleBindings(env)
    .filter((binding) => binding.env in MPL_POINT_OPTIONS)
    .map((binding) => ({
      option_id: binding.id,
      kind: MPL_POINT_OPTIONS[binding.env].kind,
    }))

export const mplPointOptionOf = (
  optionId: string,
  env: NodeJS.ProcessEnv = process.env
): { kind: "postapont" | "locker" } | null => {
  const found = mplPointOptions(env).find((o) => o.option_id === optionId)
  return found ? { kind: found.kind } : null
}

/** The MPL home delivery, when bound: the checkout shows it with the MPL name. */
export const mplHomeOptions = (
  env: NodeJS.ProcessEnv = process.env
): { option_id: string }[] =>
  resolveShippingOptionRoleBindings(env)
    .filter((binding) => binding.env === "ACROPORA_SO_MPL_HOME")
    .map((binding) => ({ option_id: binding.id }))
