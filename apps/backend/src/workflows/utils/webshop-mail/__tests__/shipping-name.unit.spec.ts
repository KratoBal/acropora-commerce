import { englishShippingName, shippingFixedNames, shippingTextKeys } from "../shipping-name"

/*
  WHAT TURNS THIS RED (card acf45cd3): a bound option the storefront cannot name outside Hungarian. Foxpost has no dictionary
  text, so it must come with a fixed name (measured on the test shop: an English summary read "Foxpost csomagpont").
*/
const env = { ACROPORA_SO_GLS_HOME: "so_gls", ACROPORA_SO_FOXPOST: "so_fox" } as unknown as NodeJS.ProcessEnv

describe("the delivery method's name outside Hungarian", () => {
  it("a bound option has a dictionary key or a fixed name, never both", () => {
    // the other roles keep the shop's default ids
    expect(shippingTextKeys(env)).toMatchObject({ so_gls: "checkoutShipping.modeGlsHome" })
    expect(shippingTextKeys(env)).not.toHaveProperty("so_fox")
    expect(shippingFixedNames(env)).toEqual({ so_fox: "FOXPOST" })
  })

  it("the mail says the same", () => {
    expect(englishShippingName({ name: "Foxpost csomagpont", shipping_option_id: "so_fox" }, env)).toBe("FOXPOST")
    expect(englishShippingName({ name: "Valami", shipping_option_id: "so_x" }, env)).toBe("Valami")
  })
})
