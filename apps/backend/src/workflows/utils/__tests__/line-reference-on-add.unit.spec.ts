import { lineReferenceOnAdd } from "../line-reference-on-add"
import { OMNIBUS_LINE_KEY } from "../omnibus-line-snapshot"

type Line = { variant_id: string; metadata?: Record<string, unknown> | null }

const shop = ({ lines = [] as Line[], reference = "ref-now" as string | null, onSale = true } = {}) => {
  const asked: string[] = []
  const graph = async (input: { entity: string; fields: string[] }) => {
    if (input.entity === "cart") return { data: [{ id: "cart_1", region_id: "reg_1", currency_code: "huf", items: lines }] }
    asked.push(input.fields.join(","))
    if (input.fields.includes("metadata"))
      return { data: [{ id: "v1", metadata: reference ? { [OMNIBUS_LINE_KEY]: reference } : {} }] }
    return {
      data: [{ id: "v1", calculated_price: { calculated_price: { price_list_type: onSale ? "sale" : null } } }],
    }
  }
  return { container: { resolve: () => ({ graph }) as never }, asked }
}

const referenceFor = (world: ReturnType<typeof shop>) => lineReferenceOnAdd(world.container, "cart_1", "v1")

describe("the reference an added item arrives with", () => {
  it("is what the line of this variant already carries, also when the sale changed since", async () => {
    const lines = [{ variant_id: "v1", metadata: { [OMNIBUS_LINE_KEY]: "ref-then" } }]
    for (const world of [shop({ lines }), shop({ lines, onSale: false, reference: null })]) {
      expect(await referenceFor(world)).toBe("ref-then")
      expect(world.asked).toEqual([])
    }
  })

  it("is none when the line has none, also when a sale started since", async () => {
    for (const metadata of [{}, null, undefined]) {
      expect(await referenceFor(shop({ lines: [{ variant_id: "v1", metadata }] }))).toBeNull()
    }
  })

  it("is what the refresh will write, for the first of a variant", async () => {
    expect(await referenceFor(shop())).toBe("ref-now")
    expect(await referenceFor(shop({ lines: [{ variant_id: "v2", metadata: { [OMNIBUS_LINE_KEY]: "other" } }] }))).toBe("ref-now")
    expect(await referenceFor(shop({ onSale: false }))).toBeNull()
    expect(await referenceFor(shop({ reference: null }))).toBeNull()
  })

  it("never comes from a line that has data of its own", async () => {
    const lines = [{ variant_id: "v1", metadata: { recipient: "a", [OMNIBUS_LINE_KEY]: "theirs" } }]
    expect(await referenceFor(shop({ lines }))).toBe("ref-now")
  })
})
