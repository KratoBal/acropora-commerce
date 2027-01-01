import middlewares from "../middlewares"
import {
  allowClientCustomerMetadata,
  refuseCustomerMetadataUpdate,
} from "../refuse-client-customer-metadata"

const call = (guard: typeof allowClientCustomerMetadata, body: unknown) => {
  const res = {
    statusCode: 0,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json: jest.fn(),
  }
  const next = jest.fn()
  guard({ body } as never, res as never, next)
  return { res, next }
}

const route = (matcher: string) =>
  middlewares.routes?.find(
    (r) => r.matcher === matcher && ((r as { methods?: string[] }).methods ?? []).includes("POST")
  )

/**
 * THE REGISTRATION'S ÁSZF RECORD CANNOT BE WRITTEN BY THE CLIENT (audit A4,
 * customer twin), nor any other key the storefront does not send. What must fail: a
 * forged `aszf_elfogadas`, or a key nobody listed, getting through the customer creation; any `metadata` (even `{}` or null, which a replace
 * would turn into a wipe) getting through the customer update; an ordinary
 * registration or profile update refused; either route left without its guard.
 */
describe("the customer creation", () => {
  it.each([
    { email: "a@b.hu", metadata: { aszf_elfogadas: { idopont: "2020-01-01T00:00:00.000Z", verzio: "hamis" } } },
    { metadata: { aszf_elfogadas: null } },
    { metadata: { other: 1, aszf_elfogadas: {} } },
    // the cookie decision is the server's record too (card d5515c7d)
    { email: "a@b.hu", metadata: { suti_hozzajarulas: { verzio: "x", statisztika: true, marketing: true, idopont: "2020-01-01T00:00:00.000Z" } } },
    { metadata: { suti_hozzajarulas: null } },
    // the migration's keys are the server's (barracuda 74720): a forged tie to an old UNAS customer would take his points
    { email: "a@b.hu", metadata: { unas_customer_id: "101", unas_identity: "verified" } },
    { metadata: { unas_identity: "imported" } },
    { metadata: { UNAS_Customer_Id: "101" } },
    { metadata: { other: 1, unas_username: "x" } },
    // whether the address is confirmed is the server's to say, in any spelling of the key
    { email: "a@b.hu", metadata: { acropora_verified_email: "a@b.hu" } },
    { email: "a@b.hu", metadata: { ACROPORA_VERIFIED_EMAIL: "a@b.hu" } },
    { email: "a@b.hu", metadata: { "acropora_verified_email ": "a@b.hu", storefront_locale: "hu" } },
    { metadata: { acropora_address_settled: "a@b.hu" } },
    // a key nobody listed, beside a listed one too; a listed one with a value it does not take; not an object at all
    { metadata: { other: 1 } },
    { metadata: { storefront_locale: "en", other: 1 } },
    { metadata: { storefront_locale: "de" } },
    { metadata: { storefront_locale: { x: 1 } } },
    { metadata: { toString: "hu" } },
    { metadata: "storefront_locale" },
    { metadata: ["en"] },
  ])("refuses %j", (body) => {
    const { res, next } = call(allowClientCustomerMetadata, body)
    expect(res.statusCode).toBe(400)
    expect(next).not.toHaveBeenCalled()
  })

  it.each([
    undefined,
    {},
    { email: "a@b.hu", first_name: "A" },
    { metadata: undefined },
    { metadata: {} },
    { metadata: null },
    { metadata: { storefront_locale: "en" } },
    { metadata: { storefront_locale: "hu" } },
  ])("lets %j through", (body) => {
    const { res, next } = call(allowClientCustomerMetadata, body)
    expect(next).toHaveBeenCalledTimes(1)
    expect(res.statusCode).toBe(0)
  })

  it("guards POST /store/customers", () => {
    expect(route("/store/customers")?.middlewares).toContain(allowClientCustomerMetadata)
  })
})

describe("the customer update", () => {
  it.each([
    { metadata: { aszf_elfogadas: { verzio: "hamis" } } },
    { metadata: { anything: 1 } },
    { metadata: {} },
    { metadata: null },
    { first_name: "A", metadata: {} },
  ])("refuses %j", (body) => {
    const { res, next } = call(refuseCustomerMetadataUpdate, body)
    expect(res.statusCode).toBe(400)
    expect(next).not.toHaveBeenCalled()
  })

  it.each([undefined, {}, { first_name: "A", last_name: "B", phone: null }, { metadata: undefined, first_name: "A" }])(
    "lets %j through",
    (body) => {
      const { res, next } = call(refuseCustomerMetadataUpdate, body)
      expect(next).toHaveBeenCalledTimes(1)
      expect(res.statusCode).toBe(0)
    }
  )

  it("guards POST /store/customers/me", () => {
    expect(route("/store/customers/me")?.middlewares).toContain(refuseCustomerMetadataUpdate)
  })
})
