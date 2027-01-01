import { Modules } from "@medusajs/framework/utils"

import { customerOrigin } from "../../workflows/utils/customer-import/created-by-import"
import { UNAS_IMPORT_MARK } from "../../workflows/utils/customer-import/unas-customers"
import { requestAddressConfirmation } from "../../workflows/utils/customer-address/request-confirmation"
import { settleAddress } from "../../workflows/utils/customer-address/settle-address"
import customerCreatedAddress, { config } from "../customer-created-address"

jest.mock("../../workflows/utils/customer-address/request-confirmation", () => ({ requestAddressConfirmation: jest.fn(async () => "sent") }))
jest.mock("../../workflows/utils/customer-address/settle-address", () => ({ settleAddress: jest.fn(async () => "waiting") }))

/*
  WHAT TURNS THIS RED (K6, nautilus 2026-12-22; task megerositett-cim): a customer the UNAS import CREATED being settled or mailed (the import
  creates them through the customer module, whose ORM hook raises `customer.created`, an internal event the Redis bus still hands to every
  subscriber); a real registration (no mark) getting no confirmation mail; an account whose address is confirmed at its making mailed for
  nothing; another mark value counting as an import; A FAILED READ mailing or settling (barracuda on #1197: a mail to an imported customer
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
const registered = { metadata: { storefront_locale: "en" } }

const run = async (customer: { metadata?: Record<string, unknown> | null } | Error, data: Record<string, unknown> = { id: "cus_1" }) => {
  const container = containerFor(customer)
  await customerCreatedAddress({ event: { data }, container } as never)
  return container
}
beforeEach(() => jest.clearAllMocks())

describe("customer.created", () => {
  it("is what the subscriber listens to", () => {
    expect(config.event).toBe("customer.created")
  })

  it("a customer the import created is neither settled nor mailed", async () => {
    await run(imported)
    expect(settleAddress).not.toHaveBeenCalled()
    expect(requestAddressConfirmation).not.toHaveBeenCalled()
  })

  it("a registration is mailed the link, once per account whatever number of times the event comes", async () => {
    const container = await run(registered)
    expect(settleAddress).toHaveBeenCalledWith(container, "cus_1")
    expect(requestAddressConfirmation).toHaveBeenCalledTimes(1)
    expect(requestAddressConfirmation).toHaveBeenCalledWith(container, "cus_1", { request: "sign-up" })
  })

  it.each(["settled", "already", "unfinished"])("an account whose address is confirmed at its making (%s) is not mailed", async (result) => {
    jest.mocked(settleAddress).mockResolvedValueOnce(result as never)
    await run(registered)
    expect(requestAddressConfirmation).not.toHaveBeenCalled()
  })

  it("no id in the event: nothing at all", async () => {
    await run(registered, {})
    expect(settleAddress).not.toHaveBeenCalled()
    expect(requestAddressConfirmation).not.toHaveBeenCalled()
  })

  it("a failed read mails nothing, settles nothing, and leaves a line with the customer id", async () => {
    await run(new Error("db down"))
    expect(settleAddress).not.toHaveBeenCalled()
    expect(requestAddressConfirmation).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toMatch(/could not tell an import from a registration for cus_1 \(Error\)/)
  })

  it("only the import's own mark is an import; another value or no metadata is a registration; a failed read is unknown", async () => {
    await expect(customerOrigin(containerFor({ metadata: { unas_import: "valami-mas" } }), "cus_1")).resolves.toEqual({ origin: "registration" })
    await expect(customerOrigin(containerFor({ metadata: null }), "cus_1")).resolves.toEqual({ origin: "registration" })
    await expect(customerOrigin(containerFor(new Error("db down")), "cus_1")).resolves.toEqual({ origin: "unknown", error: "Error" })
    await expect(customerOrigin(containerFor(imported), "cus_1")).resolves.toEqual({ origin: "import" })
  })
})
