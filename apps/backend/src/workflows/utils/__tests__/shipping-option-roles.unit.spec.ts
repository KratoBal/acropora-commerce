import {
  SHIPPING_OPTION_ROLE_BINDINGS,
  buildShippingOptionRoleMap,
  isStorePickupOption,
  mplHomeOptions,
  mplPointOptionOf,
  mplPointOptions,
  resolveShippingOptionRoleBindings,
} from "../shipping-option-roles"

const envOf = (values: Record<string, string>): NodeJS.ProcessEnv =>
  values as unknown as NodeJS.ProcessEnv

const pickup = SHIPPING_OPTION_ROLE_BINDINGS.find(
  (binding) => binding.env === "ACROPORA_SO_PICKUP"
)!

describe("resolving shipping option ids from the environment", () => {
  it("keeps the built-in id when nothing overrides it", () => {
    const resolved = resolveShippingOptionRoleBindings(envOf({}))

    expect(resolved.find((b) => b.env === pickup.env)!.id).toBe(pickup.id)
  })

  it("takes a named override", () => {
    const resolved = resolveShippingOptionRoleBindings(
      envOf({ ACROPORA_SO_PICKUP: "so_another_environment" })
    )

    expect(resolved.find((b) => b.env === pickup.env)!.id).toBe(
      "so_another_environment"
    )
  })

  it("ignores an empty override instead of unmapping the option", () => {
    const resolved = resolveShippingOptionRoleBindings(
      envOf({ ACROPORA_SO_PICKUP: "" })
    )

    expect(resolved.find((b) => b.env === pickup.env)!.id).toBe(pickup.id)
  })

  it("ignores a whitespace-only override and trims a real one", () => {
    const blank = resolveShippingOptionRoleBindings(
      envOf({ ACROPORA_SO_PICKUP: "   " })
    )
    expect(blank.find((b) => b.env === pickup.env)!.id).toBe(pickup.id)

    const padded = resolveShippingOptionRoleBindings(
      envOf({ ACROPORA_SO_PICKUP: "  so_padded  " })
    )
    expect(padded.find((b) => b.env === pickup.env)!.id).toBe("so_padded")
  })

  it("still maps the role after an empty override, which is the point", () => {
    const map = buildShippingOptionRoleMap(envOf({ ACROPORA_SO_PICKUP: "" }))

    expect(map.get(pickup.id)).toBe(pickup.role)
    expect(map.has("")).toBe(false)
  })

  it("maps every binding, so an override cannot shrink the table", () => {
    const map = buildShippingOptionRoleMap(envOf({}))

    // every built-in id; the MPL bindings have none, they exist only by their variable (below)
    for (const binding of SHIPPING_OPTION_ROLE_BINDINGS.filter((b) => b.id !== "")) {
      expect(map.get(binding.id)).toBe(binding.role)
    }
  })
})

/*
  MPL (card 0588e52b): NO BUILT-IN ID, ON PURPOSE. The start-up check refuses a shop whose bound id is missing, and the three options
  exist in no environment yet. WHAT TURNS THIS RED: an MPL binding with a default id; an unset MPL variable mapped to "" (a role for
  the empty id); a set one not mapped; the point options mixing the Postapont and the locker, or listing the home delivery.
*/
describe("the MPL bindings", () => {
  const MPL_ENV = {
    ACROPORA_SO_MPL_HOME: "so_mpl_home",
    ACROPORA_SO_MPL_POSTAPONT: "so_mpl_pp",
    ACROPORA_SO_MPL_LOCKER: "so_mpl_locker",
  }

  it("have no built-in id, and without their variables they are not bindings at all", () => {
    for (const env of Object.keys(MPL_ENV))
      expect(SHIPPING_OPTION_ROLE_BINDINGS.find((b) => b.env === env)!.id).toBe("")
    const resolved = resolveShippingOptionRoleBindings(envOf({}))
    expect(resolved.some((b) => b.role.startsWith("MPL_"))).toBe(false)
    expect(resolved.some((b) => b.id === "")).toBe(false)
    expect(buildShippingOptionRoleMap(envOf({})).has("")).toBe(false)
    expect(mplPointOptions(envOf({}))).toEqual([])
    expect(mplHomeOptions(envOf({}))).toEqual([])
  })

  it("an empty or whitespace variable is still no binding", () => {
    const resolved = resolveShippingOptionRoleBindings(envOf({ ACROPORA_SO_MPL_HOME: "  ", ACROPORA_SO_MPL_LOCKER: "" }))
    expect(resolved.some((b) => b.role.startsWith("MPL_"))).toBe(false)
  })

  it("set, each maps to its role, and the point options say which kind of point", () => {
    const env = envOf(MPL_ENV)
    const map = buildShippingOptionRoleMap(env)
    expect(map.get("so_mpl_home")).toBe("MPL_HOME")
    expect(map.get("so_mpl_pp")).toBe("MPL_POSTAPONT")
    expect(map.get("so_mpl_locker")).toBe("MPL_LOCKER")
    expect(mplPointOptions(env)).toEqual([
      { option_id: "so_mpl_pp", kind: "postapont" },
      { option_id: "so_mpl_locker", kind: "locker" },
    ])
    expect(mplHomeOptions(env)).toEqual([{ option_id: "so_mpl_home" }])
    expect(mplPointOptionOf("so_mpl_pp", env)).toEqual({ kind: "postapont" })
    expect(mplPointOptionOf("so_mpl_locker", env)).toEqual({ kind: "locker" })
    expect(mplPointOptionOf("so_mpl_home", env)).toBeNull()
    expect(mplPointOptionOf(pickup.id, env)).toBeNull()
  })
})

/*
  WHAT TURNS THIS RED (V0.3, the store pickup rule both readers share). The pickup option not recognised by its id; any
  OTHER role's option taken for a pickup (the GLS home delivery is not collected in the store); the environment's
  override ignored (a staging id would then never be a pickup); a missing, empty or non-string id taken for one; the
  rule matching by name.
*/
describe("isStorePickupOption", () => {
  it("is true for the pickup option's id and false for every other role's option", () => {
    expect(isStorePickupOption(pickup.id, envOf({}))).toBe(true)
    for (const other of SHIPPING_OPTION_ROLE_BINDINGS.filter((b) => b.role !== "PICKUP" && b.id !== ""))
      expect(isStorePickupOption(other.id, envOf({}))).toBe(false)
  })

  it("follows the environment's override of the pickup id, and drops the built-in one then", () => {
    const env = envOf({ ACROPORA_SO_PICKUP: "so_another_environment" })
    expect(isStorePickupOption("so_another_environment", env)).toBe(true)
    expect(isStorePickupOption(pickup.id, env)).toBe(false)
  })

  it("is false for a missing, empty or non-string id, and for the option's NAME", () => {
    for (const value of [undefined, null, "", 0, {}, pickup.name])
      expect(isStorePickupOption(value, envOf({}))).toBe(false)
  })
})
