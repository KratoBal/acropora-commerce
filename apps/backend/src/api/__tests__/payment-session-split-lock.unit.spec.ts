import { EventEmitter } from "events"

import { rejoinSharedSplitUnderLock, SPLIT_LOCK_KEY } from "../../workflows/utils/split-completion"
import middlewares from "../middlewares"
import { paymentSessionUnderSplitLock } from "../payment-session-split-lock"

const flush = () => new Promise((resolve) => setImmediate(resolve))

jest.mock("../../workflows/utils/split-completion", () => ({
  ...jest.requireActual("../../workflows/utils/split-completion"),
  rejoinSharedSplitUnderLock: jest.fn(async () => ({ rejoined: false })),
}))
jest.mock("../../workflows/utils/split-completion-operations", () => ({ splitCompletionOperations: () => ({}) }))
jest.mock("../../workflows/utils/shipping-option-roles", () => ({
  ...jest.requireActual("../../workflows/utils/shipping-option-roles"),
  resolveShippingOptionRoleBindings: () => [{ env: "ACROPORA_SO_PICKUP", id: "so_pickup" }],
}))
const rejoin = jest.mocked(rejoinSharedSplitUnderLock)
beforeEach(() => rejoin.mockClear())

/** One request through the middleware, with a lock that says whether it is held. */
const request = (cartId: string | null, refuseLock?: Error) => {
  const lock = { key: "", held: false }
  const locking = {
    execute: async (key: string, job: () => Promise<unknown>) => {
      if (refuseLock) throw refuseLock
      lock.key = key
      lock.held = true
      await job()
      lock.held = false
    },
  }
  const graph = async () => ({ data: [{ id: "pay_col_1", cart: cartId ? { id: cartId } : null }] })
  const res = Object.assign(new EventEmitter(), { destroyed: false })
  const next = jest.fn()
  const req = {
    params: { id: "pay_col_1" },
    scope: { resolve: (name: string) => (name === "locking" ? locking : { graph }) },
  }
  const done = paymentSessionUnderSplitLock(req as never, res as never, next)
  return { lock, res, next, done }
}

// card b3ac8a37: the storefront's other way to change the payment waits for a running split completion
describe("a payment session under the split's lock", () => {
  it("is made while the lock is held, until the answer has gone", async () => {
    const { lock, res, next, done } = request("cart_1")
    await flush()
    expect(next).toHaveBeenCalledWith()
    expect(lock).toEqual({ key: SPLIT_LOCK_KEY("cart_1"), held: true })

    res.emit("finish")
    await done
    expect(lock.held).toBe(false)
  })

  // t-20261226-vegyes-vissza: the pickup lines are back before Medusa drops the session and reads the amount
  it("brings the pickup lines back under the lock, before the session is made", async () => {
    let held = false
    let asked: jest.Mock | undefined
    const { lock, next, done, res } = request("cart_1")
    rejoin.mockImplementationOnce(async () => {
      held = lock.held
      asked = next
      expect(next).not.toHaveBeenCalled()
      return { rejoined: true }
    })
    await flush()

    expect(rejoin).toHaveBeenCalledWith("cart_1", {})
    expect(held).toBe(true)
    expect(asked).toHaveBeenCalledWith()
    res.emit("finish")
    await done
  })

  it("a rejoin that fails makes no session", async () => {
    const broken = new Error("lines could not be moved")
    rejoin.mockRejectedValueOnce(broken)
    const { next, done } = request("cart_1")
    await done
    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith(broken)
  })

  it("is let go when the client leaves before an answer", async () => {
    const { lock, res, done } = request("cart_1")
    await flush()

    res.emit("close")
    await done
    expect(lock.held).toBe(false)
  })

  it("a collection without a cart passes without a lock", async () => {
    const { lock, next, done } = request(null)
    await done
    expect(next).toHaveBeenCalledWith()
    expect(lock.key).toBe("")
  })

  it("a lock it cannot get is an error, not a session made without it", async () => {
    const refused = new Error("lock timeout")
    const { next, done } = request("cart_1", refused)
    await done
    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith(refused)
  })

  it("guards Medusa's payment-sessions route, after the checks that only read", () => {
    const route = (middlewares.routes ?? []).find(
      (r) => r.matcher === "/store/payment-collections/:id/payment-sessions"
    )
    expect(route?.middlewares?.at(-1)).toBe(paymentSessionUnderSplitLock)
  })
})
