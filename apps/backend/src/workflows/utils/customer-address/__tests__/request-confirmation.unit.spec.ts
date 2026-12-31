import { Modules } from "@medusajs/framework/utils"

const notifyAddressConfirm = jest.fn()
jest.mock("../../webshop-mail/account-mails", () => ({ notifyAddressConfirm: (...a: unknown[]) => notifyAddressConfirm(...a) }))

import { requestAddressConfirmation } from "../request-confirmation"

/*
  WHAT TURNS THIS RED: a fourth mail to one address in a day; the count kept by the account (deleted and opened again, it would start over) or by the
  spelling; a mail to a confirmed address or a guest record; a mail that could not go using up a try; two askings under one key; a throw.
*/
let n = 0
const container = (over: Record<string, unknown> = {}) =>
  ({
    resolve: (key: string) => {
      if (key === Modules.CUSTOMER)
        return { retrieveCustomer: async (id: string) => ({ id, email: "vevo@example.hu", has_account: true, metadata: null, ...over }) }
      if (key === Modules.AUTH) return { listProviderIdentities: async () => [] }
      throw new Error(key)
    },
  }) as never
const fresh = () => ({ email: `vevo${n++}@example.hu` })
beforeEach(() => notifyAddressConfirm.mockReset().mockResolvedValue({ sent: true }))

describe("requestAddressConfirmation", () => {
  it("three a day to one address, whichever account and spelling asks", async () => {
    const { email } = fresh()
    expect(await requestAddressConfirmation(container({ email }), "cus_1", { request: "sign-up" })).toBe("sent")
    expect(await requestAddressConfirmation(container({ email: email.toUpperCase() }), "cus_2")).toBe("sent")
    expect(await requestAddressConfirmation(container({ email }), "cus_3")).toBe("sent")
    expect(await requestAddressConfirmation(container({ email }), "cus_4")).toBe("too_many")
    expect(notifyAddressConfirm).toHaveBeenCalledTimes(3)
    expect(await requestAddressConfirmation(container(fresh()), "cus_4")).toBe("sent")
  })

  it("the sign-up's asking is one, every later one is its own", async () => {
    const who = container(fresh())
    await requestAddressConfirmation(who, "cus_1", { request: "sign-up" })
    await requestAddressConfirmation(who, "cus_1")
    await requestAddressConfirmation(who, "cus_1")
    const requests = notifyAddressConfirm.mock.calls.map(([, input]) => (input as { request: string }).request)
    expect(requests[0]).toBe("sign-up")
    expect(new Set(requests).size).toBe(3)
  })

  it("a mail that waits in the outbox is sent; one that could not go gives its try back", async () => {
    const who = container(fresh())
    notifyAddressConfirm.mockResolvedValueOnce({ sent: false, reason: "queued" })
    expect(await requestAddressConfirmation(who, "cus_1")).toBe("sent")
    notifyAddressConfirm.mockResolvedValue({ sent: false, reason: "mail_off" })
    for (let i = 0; i < 5; i++) expect(await requestAddressConfirmation(who, "cus_1")).toBe("unavailable")
    notifyAddressConfirm.mockResolvedValue({ sent: true })
    expect([await requestAddressConfirmation(who, "cus_1"), await requestAddressConfirmation(who, "cus_1")]).toEqual(["sent", "sent"])
    expect(await requestAddressConfirmation(who, "cus_1")).toBe("too_many")
  })

  it("a confirmed address, a guest record, no address: no mail", async () => {
    const { email } = fresh()
    expect(await requestAddressConfirmation(container({ email, metadata: { acropora_verified_email: email } }), "cus_1")).toBe("confirmed")
    expect(await requestAddressConfirmation(container({ has_account: false }), "cus_1")).toBe("unavailable")
    expect(await requestAddressConfirmation(container({ email: null }), "cus_1")).toBe("unavailable")
    expect(notifyAddressConfirm).not.toHaveBeenCalled()
  })

  it("never throws", async () => {
    notifyAddressConfirm.mockRejectedValue(new Error("x"))
    expect(await requestAddressConfirmation(container(fresh()), "cus_1")).toBe("unavailable")
    expect(await requestAddressConfirmation({ resolve: () => { throw new Error("x") } } as never, "cus_1")).toBe("unavailable")
  })
})
