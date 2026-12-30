import { OMNIBUS_LINE_KEY } from "../../../../workflows/utils/omnibus-line-snapshot"
import { lineReferenceOnAdd } from "../../../../workflows/utils/line-reference-on-add"
import middlewares from "../../../middlewares"
import { refuseClientCartMetadata } from "../../../refuse-client-cart-metadata"
import { carryLineReference } from "../carry-line-reference"

jest.mock("../../../../workflows/utils/line-reference-on-add", () => ({ lineReferenceOnAdd: jest.fn() }))

const read = lineReferenceOnAdd as jest.MockedFunction<typeof lineReferenceOnAdd>
const logged: string[] = []

const run = async (request: { validatedBody?: unknown; body?: unknown }) => {
  const next = jest.fn()
  await carryLineReference(
    { params: { id: "cart_1" }, scope: { resolve: () => ({ error: (text: string) => logged.push(text) }) }, ...request } as never,
    {} as never,
    next
  )
  expect(next).toHaveBeenCalledTimes(1)
}

describe("the add-to-cart middleware", () => {
  beforeEach(() => {
    read.mockReset()
    logged.length = 0
  })

  it("is registered after the refusal of client metadata", () => {
    const at = (handler: unknown) =>
      (middlewares.routes ?? []).findIndex(
        (route) => route.matcher === "/store/carts/:id/line-items" && (route.middlewares as unknown[] | undefined)?.includes(handler)
      )
    expect(at(refuseClientCartMetadata)).toBeGreaterThanOrEqual(0)
    expect(at(carryLineReference)).toBeGreaterThan(at(refuseClientCartMetadata))
  })

  it("puts the reference on the item the route will read", async () => {
    read.mockResolvedValue("ref")
    const validatedBody: Record<string, unknown> = { variant_id: "v1", quantity: 1 }
    const body: Record<string, unknown> = { variant_id: "v1", quantity: 1 }
    await run({ validatedBody, body })
    expect(validatedBody.metadata).toEqual({ [OMNIBUS_LINE_KEY]: "ref" })
    const raw: Record<string, unknown> = { variant_id: "v1", quantity: 1 }
    await run({ body: raw })
    expect(raw.metadata).toEqual({ [OMNIBUS_LINE_KEY]: "ref" })
  })

  it("leaves an item with its own metadata, and one with no reference", async () => {
    const own = { variant_id: "v1", metadata: { note: "x" } }
    await run({ validatedBody: own })
    expect(own.metadata).toEqual({ note: "x" })
    expect(read).not.toHaveBeenCalled()
    read.mockResolvedValue(null)
    const plain: Record<string, unknown> = { variant_id: "v1" }
    await run({ validatedBody: plain })
    expect(plain.metadata).toBeUndefined()
  })

  it("lets the add go on when the lookup fails", async () => {
    read.mockRejectedValue(new Error("no database"))
    const item: Record<string, unknown> = { variant_id: "v1" }
    await run({ validatedBody: item })
    expect(item.metadata).toBeUndefined()
    expect(logged).toHaveLength(1)
  })
})
