import { ShippingPricingSettings } from "../../modules/commerce-settings/accessor"
import { ruleForRole } from "../../workflows/utils/shipping-eligibility"
import { MPL_BINDINGS, planMplCreate, planMplEnable } from "../create-mpl-shipping-options"

/*
  THE TWO STEPS OF THE MPL OPTIONS (card 0588e52b). One Acropora option the shop cannot price takes every cart's shipping list down
  (Medusa prices them together), so an MPL option is created hidden and shown only when it can be priced. WHAT TURNS THIS RED: an
  existing option created again; an option shown while its id is not bound here, bound to another option, without its price, or
  without its role's shipping_class rule (a heavy cart would see MPL); an option already shown planned again.
*/
const settings: ShippingPricingSettings = {
  shipping_gls_normal_huf: 3_500,
  shipping_gls_heavy_huf: 4_500,
  shipping_foxpost_huf: 1_150,
  free_shipping_threshold_gls_huf: 50_000,
  free_shipping_threshold_foxpost_huf: 30_000,
  shipping_mpl_home_huf: 2_490,
  shipping_mpl_postapont_huf: 1_890,
  shipping_mpl_locker_huf: 1_390,
}
const ENV = {
  ACROPORA_SO_MPL_HOME: "so_home",
  ACROPORA_SO_MPL_POSTAPONT: "so_pp",
  ACROPORA_SO_MPL_LOCKER: "so_locker",
} as unknown as NodeJS.ProcessEnv
const classRule = (role: Parameters<typeof ruleForRole>[0]) => ({ id: `r_${role}`, ...ruleForRole(role) })
const hidden = { id: "r_shown", attribute: "enabled_in_store", operator: "eq", value: "false" }
const ready = [
  { id: "so_home", name: "MPL házhozszállítás", rules: [hidden, classRule("MPL_HOME")] },
  { id: "so_pp", name: "MPL Postapont", rules: [classRule("MPL_POSTAPONT")] },
  { id: "so_locker", name: "MPL csomagautomata", rules: [{ ...hidden, value: "true" }, classRule("MPL_LOCKER")] },
]

describe("planMplCreate", () => {
  it("creates the three MPL options by the binding table's names, and only the missing ones", () => {
    expect(MPL_BINDINGS.map((b) => b.name)).toEqual(["MPL házhozszállítás", "MPL Postapont", "MPL csomagautomata"])
    expect(planMplCreate([]).map((b) => b.env)).toEqual([
      "ACROPORA_SO_MPL_HOME",
      "ACROPORA_SO_MPL_POSTAPONT",
      "ACROPORA_SO_MPL_LOCKER",
    ])
    expect(planMplCreate([{ id: "so_pp", name: "MPL Postapont" }]).map((b) => b.role)).toEqual(["MPL_HOME", "MPL_LOCKER"])
    expect(planMplCreate(ready)).toEqual([])
  })
})

describe("planMplEnable", () => {
  it("shows a bound, priced option with its class rule: a hidden one is updated, one without the rule gets it, a shown one is left", () => {
    expect(planMplEnable({ existing: ready, env: ENV, settings })).toEqual([
      { name: "MPL házhozszállítás", action: "enable", option_id: "so_home", rule_id: "r_shown" },
      { name: "MPL Postapont", action: "enable", option_id: "so_pp", rule_id: null },
      { name: "MPL csomagautomata", action: "ok", option_id: "so_locker" },
    ])
  })

  it("blocks an option that is missing, unbound or bound to another one", () => {
    const steps = planMplEnable({
      existing: ready.slice(0, 2),
      env: { ...ENV, ACROPORA_SO_MPL_HOME: "so_other", ACROPORA_SO_MPL_POSTAPONT: "" } as never,
      settings,
    })
    expect(steps.map((s) => s.action)).toEqual(["blocked", "blocked", "blocked"])
    expect(steps.map((s) => (s.action === "blocked" ? s.reason : ""))).toEqual([
      "ACROPORA_SO_MPL_HOME is not so_home in this environment",
      "ACROPORA_SO_MPL_POSTAPONT is not so_pp in this environment",
      "no such option yet (run create first)",
    ])
  })

  it("blocks an option whose placeholder price is unset", () => {
    const [home] = planMplEnable({ existing: ready, env: ENV, settings: { ...settings, shipping_mpl_home_huf: null } })
    expect(home).toEqual({ name: "MPL házhozszállítás", action: "blocked", reason: "shipping_mpl_home_huf is not set (Admin, placeholder)" })
  })

  it("blocks an option without its role's shipping_class rule, or with another role's", () => {
    const steps = planMplEnable({
      existing: [
        { ...ready[0], rules: [hidden] },
        { ...ready[1], rules: [classRule("MPL_LOCKER")] },
        { ...ready[2], rules: [{ ...hidden, value: "true" }, classRule("GLS_HEAVY")] },
      ],
      env: ENV,
      settings,
    })
    expect(steps.every((s) => s.action === "blocked" && /shipping_class rule/.test(s.reason))).toBe(true)
  })
})
