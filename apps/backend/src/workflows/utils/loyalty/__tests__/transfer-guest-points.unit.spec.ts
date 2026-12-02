import { Modules } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../../../modules/loyalty"
import customerCreatedLoyaltyTransfer, { config } from "../../../../subscribers/customer-created-loyalty-transfer"
import { MERGED_INTO_METADATA_KEY, transferGuestPoints } from "../transfer-guest-points"

/*
  WHAT TURNS THIS RED (card e295215d): a registration not taking over the guest's points; the lower-case form of the address not
  searched (Medusa's filter is an exact match); a guest checkout's record (has_account false) or a registered customer taking points;
  the customer itself treated as its own guest; the OS's guest or a guest with points not getting `merged_into` (the OS relinks on it),
  or a guest without points and without the OS key getting it; a ledger failure throwing out of the registration instead of being
  logged with what to move by hand; the subscriber not listening to customer.created.
*/
type Guest = { id: string; email: string; has_account: boolean; metadata?: Record<string, unknown> | null }

const make = (opts: {
  customer?: { id: string; email?: string | null; has_account?: boolean | null }
  guests?: Guest[]
  transfer?: jest.Mock
}) => {
  const logger = { info: jest.fn(), error: jest.fn() }
  const transfer =
    opts.transfer ??
    jest.fn(async (i: { from_customer_id: string }) => ({ points: i.from_customer_id === "cus_guest" ? 750 : 0, repeated: false }))
  const listCustomers = jest.fn(async () => opts.guests ?? [])
  const updateCustomers = jest.fn(async () => ({}))
  const container = {
    resolve: (key: string) => {
      if (key === "logger") return logger
      if (key === Modules.CUSTOMER)
        return {
          retrieveCustomer: async () => opts.customer ?? { id: "cus_reg", email: " Vevo@Example.hu ", has_account: true },
          listCustomers,
          updateCustomers,
        }
      if (key === LOYALTY_MODULE) return { transferPoints: transfer }
      throw new Error(`unknown ${key}`)
    },
  }
  return { container, logger, transfer, listCustomers, updateCustomers }
}

const guest = (id: string, metadata: Record<string, unknown> | null = null): Guest => ({
  id,
  email: "vevo@example.hu",
  has_account: false,
  metadata,
})

describe("transferGuestPoints", () => {
  it("searches the guests of both address forms and moves each one's points to the new customer", async () => {
    const m = make({ guests: [guest("cus_guest")] })
    expect(await transferGuestPoints(m.container, "cus_reg")).toEqual({
      status: "moved",
      transfers: [{ guest_id: "cus_guest", points: 750, repeated: false, marked: true }],
    })
    expect(m.listCustomers).toHaveBeenCalledWith(
      { email: ["Vevo@Example.hu", "vevo@example.hu"], has_account: false },
      { take: 20, select: ["id", "email", "has_account", "metadata"] },
    )
    expect(m.transfer).toHaveBeenCalledWith({ from_customer_id: "cus_guest", to_customer_id: "cus_reg" })
    expect(m.updateCustomers).toHaveBeenCalledWith("cus_guest", { metadata: { [MERGED_INTO_METADATA_KEY]: "cus_reg" } })
  })

  it("marks the OS's guest even without points, and leaves a plain guest checkout without points alone", async () => {
    const m = make({ guests: [guest("cus_os", { acropora_customer_number: "VEVO-1" }), guest("cus_plain")] })
    const outcome = await transferGuestPoints(m.container, "cus_reg")
    expect(outcome).toEqual({
      status: "moved",
      transfers: [
        { guest_id: "cus_os", points: 0, repeated: false, marked: true },
        { guest_id: "cus_plain", points: 0, repeated: false, marked: false },
      ],
    })
    expect(m.updateCustomers).toHaveBeenCalledTimes(1)
    expect(m.updateCustomers).toHaveBeenCalledWith("cus_os", { metadata: { [MERGED_INTO_METADATA_KEY]: "cus_reg" } })
  })

  it("does not write the mark again when the guest already carries it", async () => {
    const m = make({ guests: [guest("cus_guest", { [MERGED_INTO_METADATA_KEY]: "cus_reg" })] })
    await transferGuestPoints(m.container, "cus_reg")
    expect(m.updateCustomers).not.toHaveBeenCalled()
  })

  it("a guest checkout's customer record takes nothing over", async () => {
    const m = make({ customer: { id: "cus_g2", email: "vevo@example.hu", has_account: false }, guests: [guest("cus_guest")] })
    expect(await transferGuestPoints(m.container, "cus_g2")).toEqual({ status: "no_account" })
    expect(m.transfer).not.toHaveBeenCalled()
  })

  it("never treats the customer itself or a registered row as a guest", async () => {
    const m = make({ guests: [{ ...guest("cus_reg") }, { ...guest("cus_other"), has_account: true }] })
    expect(await transferGuestPoints(m.container, "cus_reg")).toEqual({ status: "no_guest" })
    expect(m.transfer).not.toHaveBeenCalled()
  })

  it("a failing ledger is logged with the two customers, and does not throw out of the registration", async () => {
    const m = make({ guests: [guest("cus_guest")], transfer: jest.fn(async () => Promise.reject(new Error("db down"))) })
    expect(await transferGuestPoints(m.container, "cus_reg")).toEqual({ status: "failed", message: "db down" })
    expect(m.logger.error).toHaveBeenCalledWith(expect.stringContaining("cus_guest"))
    expect(m.updateCustomers).not.toHaveBeenCalled()
  })
})

describe("customerCreatedLoyaltyTransfer", () => {
  it("listens to customer.created and moves the guest's points", async () => {
    expect(config.event).toBe("customer.created")
    const m = make({ guests: [guest("cus_guest")] })
    await customerCreatedLoyaltyTransfer({ event: { data: { id: "cus_reg" } }, container: m.container } as never)
    expect(m.transfer).toHaveBeenCalledTimes(1)
  })

  it("an event without a customer id does nothing", async () => {
    const m = make({ guests: [guest("cus_guest")] })
    await customerCreatedLoyaltyTransfer({ event: { data: {} }, container: m.container } as never)
    expect(m.transfer).not.toHaveBeenCalled()
  })
})
