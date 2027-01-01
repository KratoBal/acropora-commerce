import { Modules } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../../../modules/loyalty"
import { MERGED_INTO_METADATA_KEY, transferGuestPoints } from "../transfer-guest-points"

/*
  WHAT TURNS THIS RED (card e295215d): a registration not taking over the guest's points; the lower-case form of the address not
  searched (Medusa's filter is an exact match); a guest checkout's record (has_account false) or a registered customer taking points;
  the customer itself treated as its own guest; the OS's guest or a guest with points not getting `merged_into` (the OS relinks on it),
  or a guest without points and without the OS key getting it; a ledger failure throwing out of the registration instead of being
  logged with what to move by hand; the points moved before the mark (a credit between the two would stay on the guest); a guest
  merged into ANOTHER customer taken over; ANYTHING moved to an account whose address nobody has confirmed (task megerositett-cim).
*/
type Guest = { id: string; email: string; has_account: boolean; metadata?: Record<string, unknown> | null }

const make = (opts: {
  customer?: { id: string; email?: string | null; has_account?: boolean | null; metadata?: Record<string, unknown> | null }
  guests?: Guest[]
  transfer?: jest.Mock
  /** the guests' balances before the transfer: cus_guest has points, the others none */
  balances?: Record<string, number>
}) => {
  const logger = { info: jest.fn(), error: jest.fn() }
  const calls: string[] = []
  const balances = opts.balances ?? { cus_guest: 750 }
  const balanceOf = jest.fn(async (id: string) => balances[id] ?? 0)
  const transfer =
    opts.transfer ??
    jest.fn(async (i: { from_customer_id: string }) => {
      calls.push(`transfer ${i.from_customer_id}`)
      return { points: balances[i.from_customer_id] ?? 0, repeated: false }
    })
  const listCustomers = jest.fn(async () => opts.guests ?? [])
  const updateCustomers = jest.fn(async (id: string) => {
    calls.push(`mark ${id}`)
    return {}
  })
  const container = {
    resolve: (key: string) => {
      if (key === "logger") return logger
      if (key === Modules.CUSTOMER)
        return {
          retrieveCustomer: async () => ({ metadata: { acropora_verified_email: "vevo@example.hu" }, ...(opts.customer ?? { id: "cus_reg", email: " Vevo@Example.hu ", has_account: true }) }),
          listCustomers,
          updateCustomers,
        }
      if (key === Modules.AUTH) return { listProviderIdentities: async () => [] }
      if (key === LOYALTY_MODULE) return { transferPoints: transfer, balanceOf }
      throw new Error(`unknown ${key}`)
    },
  }
  return { container, logger, transfer, listCustomers, updateCustomers, calls }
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

  it("a failing ledger is logged with the two customers, and does not throw out of the registration; the mark stays", async () => {
    const m = make({ guests: [guest("cus_guest")], transfer: jest.fn(async () => Promise.reject(new Error("db down"))) })
    expect(await transferGuestPoints(m.container, "cus_reg")).toEqual({ status: "failed", message: "db down" })
    expect(m.logger.error).toHaveBeenCalledWith(expect.stringContaining("cus_guest"))
    // the mark is already on: the next credit or read of the guest sweeps the rest over (adjustLoyalty)
    expect(m.updateCustomers).toHaveBeenCalledWith("cus_guest", { metadata: { [MERGED_INTO_METADATA_KEY]: "cus_reg" } })
  })

  it("marks the guest BEFORE moving its points, so a credit between the two is redirected", async () => {
    const m = make({ guests: [guest("cus_guest")] })
    await transferGuestPoints(m.container, "cus_reg")
    expect(m.calls).toEqual(["mark cus_guest", "transfer cus_guest"])
  })

  it("leaves a guest already merged into ANOTHER customer alone, and logs it", async () => {
    const m = make({ guests: [guest("cus_guest", { [MERGED_INTO_METADATA_KEY]: "cus_first" })] })
    expect(await transferGuestPoints(m.container, "cus_reg")).toEqual({ status: "moved", transfers: [] })
    expect(m.transfer).not.toHaveBeenCalled()
    expect(m.updateCustomers).not.toHaveBeenCalled()
    expect(m.logger.error).toHaveBeenCalledWith(expect.stringContaining("cus_first"))
  })
})

describe("an account whose address nobody has confirmed", () => {
  const customer = (metadata: Record<string, unknown> | null) => ({ id: "cus_reg", email: "vevo@example.hu", has_account: true, metadata })

  it.each([
    ["no mark", null],
    ["a mark for another address", { acropora_verified_email: "regi@example.hu" }],
  ])("%s: no guest is even looked for, nothing is marked or moved", async (_name, metadata) => {
    const m = make({ customer: customer(metadata), guests: [guest("cus_guest")] })
    expect(await transferGuestPoints(m.container, "cus_reg")).toEqual({ status: "address_not_known" })
    expect(m.listCustomers).not.toHaveBeenCalled()
    expect(m.calls).toEqual([])
  })

  it("a customer brought over from the old shop needs no mark", async () => {
    const m = make({ customer: customer({ unas_identity: "imported" }), guests: [guest("cus_guest")] })
    expect((await transferGuestPoints(m.container, "cus_reg")).status).toBe("moved")
  })
})
