import { GET as googleGet } from "../google-merchant/route"
import { GET as metaGet } from "../meta-catalog/route"
import { FEED_UNAVAILABLE_MESSAGE } from "../../../services/merchant-feed-error"

const DETAIL = "ACROPORA_STOREFRONT_URL is not set: the feed has no base address for the product links"

jest.mock("../../../services/merchant-feed-loader", () => {
  const actual = jest.requireActual("../../../services/merchant-feed-loader")
  return {
    ...actual,
    loadMerchantItems: jest.fn(async () => {
      throw new actual.MerchantFeedConfigError("ACROPORA_STOREFRONT_URL is not set: the feed has no base address for the product links")
    }),
    merchantFeedDeps: jest.fn(() => ({})),
  }
})

const call = async (handler: typeof googleGet) => {
  const logged: string[] = []
  const sent: { status?: number; body?: unknown } = {}
  const req = {
    path: "/feeds/x",
    scope: { resolve: (name: string) => (name === "logger" ? { error: (m: string) => logged.push(m) } : undefined) },
  }
  const res = {
    status(code: number) {
      sent.status = code
      return this
    },
    json(body: unknown) {
      sent.body = body
      return this
    },
    setHeader: jest.fn(),
    send: jest.fn(),
  }
  await handler(req as never, res as never)
  return { sent, logged }
}

/**
 * THE PUBLIC FEEDS DO NOT TELL A STRANGER HOW THE SHOP IS CONFIGURED (K21 D3). What turns this red: the 503 body carrying the configuration error's sentence (the setting's name), the detail
 * missing from the log (the operator could not find it), a feed left with the old `error.message` answer.
 */
describe.each([
  ["google-merchant", googleGet],
  ["meta-catalog", metaGet],
])("the %s feed when it cannot be built", (_name, handler) => {
  it("answers 503 with one general sentence, and the detail goes to the log only", async () => {
    const { sent, logged } = await call(handler)
    expect(sent.status).toBe(503)
    expect(sent.body).toEqual({ message: FEED_UNAVAILABLE_MESSAGE })
    expect(JSON.stringify(sent.body)).not.toContain("ACROPORA_STOREFRONT_URL")
    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain(DETAIL)
  })
})
