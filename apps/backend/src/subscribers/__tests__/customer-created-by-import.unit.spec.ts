import { Modules } from "@medusajs/framework/utils"

import { createdByUnasImport } from "../../workflows/utils/customer-import/created-by-import"
import { UNAS_IMPORT_MARK } from "../../workflows/utils/customer-import/unas-customers"
import { grantLoyaltyBonuses } from "../../workflows/utils/loyalty/grant-bonuses"
import { transferGuestPoints } from "../../workflows/utils/loyalty/transfer-guest-points"
import { notifyCustomerRegistered } from "../../workflows/utils/webshop-mail/account-mails"
import customerCreatedLoyaltyBonus from "../customer-created-loyalty-bonus"
import customerCreatedLoyaltyTransfer from "../customer-created-loyalty-transfer"

jest.mock("../../workflows/utils/loyalty/grant-bonuses", () => ({
  grantLoyaltyBonuses: jest.fn(async () => ({ signup: { status: "credited", points: 500, repeated: false }, newsletter: { status: "off" } })),
}))
jest.mock("../../workflows/utils/webshop-mail/account-mails", () => ({ notifyCustomerRegistered: jest.fn(async () => ({ sent: true })) }))
jest.mock("../../workflows/utils/loyalty/transfer-guest-points", () => ({ transferGuestPoints: jest.fn(async () => undefined) }))

/*
  WHAT TURNS THIS RED (K6, nautilus 2026-12-22): a customer the UNAS import CREATED getting the welcome mail, the sign-up bonus or the guest
  points transfer (the import creates them through the customer module, whose ORM hook raises `customer.created`, an internal event the
  Redis bus still hands to every subscriber); a real registration (no mark) losing any of the three; another mark value or a failed
  read counting as an import.
*/
const containerFor = (customer: { metadata?: Record<string, unknown> | null } | Error) => ({
  resolve: (key: string) => {
    if (key === Modules.CUSTOMER)
      return {
        retrieveCustomer: async () => {
          if (customer instanceof Error) throw customer
          return { id: "cus_1", ...customer }
        },
      }
    throw new Error(`unknown ${key}`)
  },
})

const imported = { metadata: { unas_customer_id: "123", unas_import: UNAS_IMPORT_MARK, unas_identity: "imported" } }
const registered = { metadata: { newsletter: true } }

const runBoth = async (customer: { metadata?: Record<string, unknown> | null } | Error) => {
  jest.clearAllMocks()
  const container = containerFor(customer)
  await customerCreatedLoyaltyBonus({ event: { data: { id: "cus_1" } }, container } as never)
  await customerCreatedLoyaltyTransfer({ event: { data: { id: "cus_1" } }, container } as never)
}

describe("customer.created by the UNAS import", () => {
  it("a customer the import created gets no welcome mail, no sign-up bonus and no guest points transfer", async () => {
    await runBoth(imported)
    expect(grantLoyaltyBonuses).not.toHaveBeenCalled()
    expect(notifyCustomerRegistered).not.toHaveBeenCalled()
    expect(transferGuestPoints).not.toHaveBeenCalled()
  })

  it("a real registration still gets all three", async () => {
    await runBoth(registered)
    expect(grantLoyaltyBonuses).toHaveBeenCalledTimes(1)
    expect(notifyCustomerRegistered).toHaveBeenCalledWith(expect.anything(), { customer_id: "cus_1", loyalty_points: 500 })
    expect(transferGuestPoints).toHaveBeenCalledTimes(1)
  })

  it("only the import's own mark counts: another value, no metadata or a failed read is a registration", async () => {
    const container = (c: { metadata?: Record<string, unknown> | null } | Error) => containerFor(c)
    await expect(createdByUnasImport(container({ metadata: { unas_import: "valami-mas" } }), "cus_1")).resolves.toBe(false)
    await expect(createdByUnasImport(container({ metadata: null }), "cus_1")).resolves.toBe(false)
    await expect(createdByUnasImport(container(new Error("db down")), "cus_1")).resolves.toBe(false)
    await expect(createdByUnasImport(container(imported), "cus_1")).resolves.toBe(true)
  })
})
