import { isOnlyDefaultVariant } from "../default-variant"
import { lineTitle } from "../webshop-mail/operations"

const variant = (...options: [string, string[]][]) => ({
  product: { options: options.map(([title, values]) => ({ title, values: values.map((value) => ({ value })) })) },
})
const line = (variantTitle: string, of: unknown) => ({ product_title: "Aqua Light 200 W fűtő", variant_title: variantTitle, variant: of })

// card d39c4bd0: fails if a mail prints the stale name of a product with nothing to choose, or drops a chosen variant
describe("the only, default variant in a mail's line", () => {
  it("is never named, whatever its name says", () => {
    expect(lineTitle(line("Rena 150W fűtő", variant(["Kivitel", ["Alap"]])))).toBe("Aqua Light 200 W fűtő")
  })

  it("a product with something to choose keeps the variant's name", () => {
    expect(lineTitle(line("Pro", variant(["Kivitel", ["Alap", "Pro"]])))).toBe("Aqua Light 200 W fűtő (Pro)")
    expect(lineTitle(line("5 kg", variant(["Méret", ["5 kg"]])))).toBe("Aqua Light 200 W fűtő (5 kg)")
    expect(lineTitle(line("5 kg", variant(["Kivitel", ["Alap"]], ["Méret", ["5 kg"]])))).toBe("Aqua Light 200 W fűtő (5 kg)")
  })

  it("a line whose variant is gone falls back to the names", () => {
    expect(isOnlyDefaultVariant(null)).toBe(false)
    expect(lineTitle(line("Rena 150W fűtő", null))).toBe("Aqua Light 200 W fűtő (Rena 150W fűtő)")
  })
})
