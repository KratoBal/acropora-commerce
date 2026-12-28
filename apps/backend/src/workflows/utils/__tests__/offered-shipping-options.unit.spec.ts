import { loadOfferedBindings, modeOf, offeredBindings, rolesOf, shownInStore } from "../offered-shipping-options"
import { resolveShippingOptionRoleBindings } from "../shipping-option-roles"

/**
 * WHICH OPTIONS THE SHOP OFFERS. WHAT TURNS THIS RED: an option switched off in the Admin counted as offered; one without the rule (the seed's older options) counted as
 * switched off; a bound id the database does not have counted as offered; an unbound option let in; a failed read answered as "nothing is offered".
 */
const rule = (value: unknown, attribute = "enabled_in_store", operator = "eq") => ({ attribute, operator, value })
const env = {} as NodeJS.ProcessEnv
const all = resolveShippingOptionRoleBindings(env)

describe("shownInStore", () => {
  it.each([
    ["no rules at all", null, true],
    ["another rule only", [rule("true", "is_return")], true],
    ["switched on", [rule("true")], true],
    ["switched off", [rule("false")], false],
    ["switched off beside the class rule", [rule(["NORMAL"], "shipping_class", "in"), rule("false")], false],
    ["a rule on it that is not the Admin's switch", [rule("true", "enabled_in_store", "ne")], false],
  ])("%s", (_name, rules, shown) => {
    expect(shownInStore({ id: "so_1", rules })).toBe(shown)
  })
})

describe("offeredBindings", () => {
  it("keeps the bound options the database has and shows, and nothing else", () => {
    const [first, second] = all
    expect(
      offeredBindings([{ id: first.id }, { id: second.id, rules: [rule("false")] }, { id: "so_not_bound" }], env)
    ).toEqual([first])
  })

  it("an MPL option bound but still hidden (its state until the price is known) is not offered; shown, it is", () => {
    const mpl = { ACROPORA_SO_MPL_HOME: "so_mpl" } as unknown as NodeJS.ProcessEnv
    expect(rolesOf(offeredBindings([{ id: "so_mpl", rules: [rule("false")] }], mpl)).size).toBe(0)
    expect([...rolesOf(offeredBindings([{ id: "so_mpl", rules: [rule("true")] }], mpl))]).toEqual(["MPL_HOME"])
  })
})

describe("loadOfferedBindings", () => {
  it("asks for the bound ids with their rules", async () => {
    const graph = jest.fn(async () => ({ data: all.map(({ id }) => ({ id })) }))
    expect(await loadOfferedBindings({ graph } as never, env)).toEqual(all)
    expect(graph).toHaveBeenCalledWith({
      entity: "shipping_option",
      filters: { id: all.map(({ id }) => id) },
      fields: ["id", "rules.attribute", "rules.operator", "rules.value"],
    })
  })

  it("a database that does not answer is an error, not an empty offer", async () => {
    const graph = jest.fn().mockRejectedValue(new Error("no database"))
    await expect(loadOfferedBindings({ graph } as never, env)).rejects.toThrow("no database")
  })
})

it("the wire names tell the GLS courier from the GLS point", () => {
  expect(all.map(modeOf)).toEqual(["PICKUP", "GLS_HOME", "GLS_POINT", "GLS_HEAVY_HOME", "GLS_HEAVY_POINT", "FOXPOST"])
})
