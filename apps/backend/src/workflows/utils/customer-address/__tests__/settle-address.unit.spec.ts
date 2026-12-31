import { Modules } from "@medusajs/framework/utils"

const steps: string[] = []
const transferGuestPoints = jest.fn()
const grantLoyaltyBonuses = jest.fn()
const notifyCustomerRegistered = jest.fn()
jest.mock("../../loyalty/transfer-guest-points", () => ({ transferGuestPoints: (...a: unknown[]) => transferGuestPoints(...a) }))
jest.mock("../../loyalty/grant-bonuses", () => ({ grantLoyaltyBonuses: (...a: unknown[]) => grantLoyaltyBonuses(...a) }))
jest.mock("../../webshop-mail/account-mails", () => ({ notifyCustomerRegistered: (...a: unknown[]) => notifyCustomerRegistered(...a) }))

import { confirmAddress, settleAddress } from "../settle-address"

/*
  WHAT TURNS THIS RED: anything done before the address is confirmed; the order (the points, the bonuses, the welcome mail with what was really credited);
  a failed step taken for finished, or not run again; a settled account run again; an imported customer given a sign-up's points or mail; the earlier
  profile surviving the owner's reset, or removed AFTER the mark; an imported or an already confirmed customer losing their addresses; a
  mailed link (the password known) removing anything; a failed write taken for a confirmation.
*/
type Row = { email?: string | null; has_account?: boolean; metadata?: Record<string, unknown> | null; addresses?: { id: string }[] }
let row: Row & { id: string }
let failOn: string | null = null

const service = {
  retrieveCustomer: jest.fn(async () => structuredClone(row)),
  updateCustomers: jest.fn(async (_id: string, data: Record<string, unknown>) => {
    const { metadata, ...rest } = data as { metadata?: Record<string, unknown> }
    const what = metadata ? Object.keys(metadata).join() : "profile"
    if (failOn === what) throw new Error("db down")
    steps.push(what)
    // as Medusa: a written metadata is merged into the stored one
    row = { ...row, ...rest, metadata: { ...row.metadata, ...metadata } }
  }),
  deleteCustomerAddresses: jest.fn(async (ids: string[]) => {
    steps.push(`addresses ${ids.join()}`)
    row.addresses = []
  }),
}
const container = {
  resolve: (key: string) => {
    if (key === Modules.CUSTOMER) return service
    if (key === Modules.AUTH) return { listProviderIdentities: async () => [] }
    if (key === "logger") return { info: jest.fn(), error: jest.fn() }
    throw new Error(key)
  },
} as never
const customer = (over: Row = {}) => {
  row = { id: "cus_1", email: "vevo@example.hu", has_account: true, metadata: null, addresses: [{ id: "a1" }, { id: "a2" }], ...over }
}
const CONFIRMED = { acropora_verified_email: "vevo@example.hu" }

beforeEach(() => {
  jest.clearAllMocks()
  steps.length = 0
  failOn = null
  customer()
  transferGuestPoints.mockImplementation(async () => (steps.push("points"), { status: "moved", transfers: [] }))
  grantLoyaltyBonuses.mockImplementation(async () => (steps.push("bonuses"), { signup: { status: "credited", points: 500, repeated: false }, newsletter: { status: "none_due" } }))
  notifyCustomerRegistered.mockImplementation(async () => (steps.push("welcome"), { sent: true }))
})

describe("settleAddress", () => {
  it("nothing happens until the address is confirmed", async () => {
    expect(await settleAddress(container, "cus_1")).toBe("waiting")
    customer({ metadata: { acropora_verified_email: "regi@example.hu" } })
    expect(await settleAddress(container, "cus_1")).toBe("waiting")
    customer({ metadata: CONFIRMED, has_account: false })
    expect(await settleAddress(container, "cus_1")).toBe("waiting")
    expect(steps).toEqual([])
  })

  it("then the points, the bonuses, the welcome with the points really credited, and the record that all is done; once", async () => {
    customer({ metadata: CONFIRMED })
    expect(await settleAddress(container, "cus_1")).toBe("settled")
    expect(steps).toEqual(["points", "bonuses", "welcome", "acropora_address_settled"])
    expect(notifyCustomerRegistered).toHaveBeenCalledWith(container, { customer_id: "cus_1", loyalty_points: 500 })
    expect(await settleAddress(container, "cus_1")).toBe("already")
    expect(steps).toHaveLength(4)
  })

  it("the welcome promises no points that were not credited", async () => {
    customer({ metadata: CONFIRMED })
    grantLoyaltyBonuses.mockResolvedValue({ signup: { status: "off" }, newsletter: { status: "off" } })
    await settleAddress(container, "cus_1")
    expect(notifyCustomerRegistered).toHaveBeenCalledWith(container, { customer_id: "cus_1", loyalty_points: null })
  })

  it.each([
    ["the points", () => transferGuestPoints.mockResolvedValueOnce({ status: "failed", message: "x" })],
    ["the sign-up bonus", () => grantLoyaltyBonuses.mockResolvedValueOnce({ signup: { status: "failed", message: "x" }, newsletter: { status: "off" } })],
    ["the newsletter bonus", () => grantLoyaltyBonuses.mockResolvedValueOnce({ signup: { status: "off" }, newsletter: { status: "failed", message: "x" } })],
    ["a throw", () => transferGuestPoints.mockRejectedValueOnce(new Error("db down"))],
  ])("%s failing leaves it unfinished, without a welcome, and the next visit does it all", async (_name, fail) => {
    customer({ metadata: CONFIRMED })
    fail()
    expect(await settleAddress(container, "cus_1")).toBe("unfinished")
    expect(notifyCustomerRegistered).not.toHaveBeenCalled()
    expect(row.metadata).toEqual(CONFIRMED)
    expect(await settleAddress(container, "cus_1")).toBe("settled")
  })

  it("an address changed and confirmed again is settled again", async () => {
    customer({ metadata: { ...CONFIRMED, acropora_address_settled: "regi@example.hu" } })
    expect(await settleAddress(container, "cus_1")).toBe("settled")
  })

  it("a customer brought over from the old shop is known, and gets nothing of a sign-up's", async () => {
    customer({ metadata: { unas_identity: "imported" } })
    expect(await settleAddress(container, "cus_1")).toBe("settled")
    expect(steps).toEqual(["acropora_address_settled"])
  })
})

describe("confirmAddress", () => {
  it("by the mailed link: the mark, then what waited; the profile stays (its holder knows the password)", async () => {
    expect(await confirmAddress(container, "cus_1", { takesOver: false })).toBe("settled")
    expect(steps).toEqual(["acropora_verified_email", "points", "bonuses", "welcome", "acropora_address_settled"])
    expect(row.addresses).toHaveLength(2)
  })

  it("by the owner taking the account over: what was typed into it goes BEFORE the mark", async () => {
    await confirmAddress(container, "cus_1", { takesOver: true })
    expect(steps.slice(0, 3)).toEqual(["addresses a1,a2", "profile", "acropora_verified_email"])
    expect(service.updateCustomers).toHaveBeenCalledWith("cus_1", { first_name: null, last_name: null, phone: null, company_name: null })
  })

  it.each([
    ["an address confirmed before", { metadata: CONFIRMED }],
    ["a customer brought over from the old shop", { metadata: { unas_identity: "imported" } }],
  ])("%s: a reset takes nothing away", async (_name, over) => {
    customer(over)
    await confirmAddress(container, "cus_1", { takesOver: true })
    expect(service.deleteCustomerAddresses).not.toHaveBeenCalled()
    expect(steps).not.toContain("profile")
    expect(row.metadata).toMatchObject(CONFIRMED)
  })

  it("a guest record or one without an address confirms nothing", async () => {
    for (const over of [{ has_account: false }, { email: " " }]) {
      customer(over)
      expect(await confirmAddress(container, "cus_1", { takesOver: true })).toBe("waiting")
    }
    expect(steps).toEqual([])
  })

  it.each(["profile", "acropora_verified_email"])("a failed write (%s) is thrown, and the account stays unconfirmed", async (what) => {
    failOn = what
    await expect(confirmAddress(container, "cus_1", { takesOver: true })).rejects.toThrow("db down")
    expect(row.metadata?.acropora_verified_email).toBeUndefined()
    expect(transferGuestPoints).not.toHaveBeenCalled()
  })
})
