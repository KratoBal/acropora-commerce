import { Modules } from "@medusajs/framework/utils"

import { customerOrigin } from "../../workflows/utils/customer-import/created-by-import"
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
  Redis bus still hands to every subscriber); a real registration (no mark) losing any of the three; another mark value counting as an
  import; A FAILED READ sending the mail, crediting the bonus or moving guest points (barracuda on #1197: a mail to an imported customer
  cannot be taken back, a registration left out can be made good), or not leaving a line with the customer id.
*/
const warn = jest.fn()
const containerFor = (customer: { metadata?: Record<string, unknown> | null } | Error) => ({
  resolve: (key: string) => {
    if (key === "logger") return { warn }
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

  it("a failed read sends nothing, credits nothing, moves nothing, and leaves a line with the customer id for each subscriber", async () => {
    await runBoth(new Error("db down"))
    expect(grantLoyaltyBonuses).not.toHaveBeenCalled()
    expect(notifyCustomerRegistered).not.toHaveBeenCalled()
    expect(transferGuestPoints).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(2)
    for (const [line] of warn.mock.calls) expect(line).toMatch(/could not tell an import from a registration for cus_1 \(Error\)/)
  })

  it("only the import's own mark is an import; another value or no metadata is a registration; a failed read is unknown", async () => {
    await expect(customerOrigin(containerFor({ metadata: { unas_import: "valami-mas" } }), "cus_1")).resolves.toEqual({ origin: "registration" })
    await expect(customerOrigin(containerFor({ metadata: null }), "cus_1")).resolves.toEqual({ origin: "registration" })
    await expect(customerOrigin(containerFor(new Error("db down")), "cus_1")).resolves.toEqual({ origin: "unknown", error: "Error" })
    await expect(customerOrigin(containerFor(imported), "cus_1")).resolves.toEqual({ origin: "import" })
  })
})
