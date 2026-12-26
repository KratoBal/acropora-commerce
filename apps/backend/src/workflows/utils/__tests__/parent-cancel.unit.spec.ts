import { underPickupLock } from "../parent-cancel"
import {
  CANCEL_MARK_MINUTES,
  PARENT_CANCEL_METADATA_KEY,
  PICKUP_CART_METADATA_KEY,
  SPLIT_LOCK_KEY,
  cancelPendingOn,
} from "../split-completion"

/**
 * THE CANCEL'S SIDE OF THE SPLIT LOCK (card 44a49325). What must fail: the
 * cancel's checks of a mixed cart running outside the split's lock; an ordinary
 * order waiting on it; the mark replacing the cart's other metadata; a mark
 * that never expires.
 */
const world = (metadata: Record<string, unknown> | null, lockError?: Error) => {
  const calls: string[] = []
  let stored = metadata
  const container = {
    resolve: (key: string) => {
      if (key === "query")
        return { graph: async () => ({ data: [{ cart: { id: "cart_A", metadata: stored } }] }) }
      if (key === "locking")
        return {
          execute: async (lock: string, job: () => Promise<unknown>) => {
            calls.push(`lock ${lock}`)
            if (lockError) throw lockError
            const result = await job()
            calls.push("unlock")
            return result
          },
        }
      return {
        updateCarts: async (_id: string, data: { metadata: Record<string, unknown> }) => {
          calls.push("write")
          stored = data.metadata
        },
      }
    },
  }
  return { calls, container: container as never, metadata: () => stored }
}

const announce = (job: () => Promise<void>) => job()

describe("underPickupLock", () => {
  it("runs a mixed cart's job under the split's lock, and the mark keeps the other metadata", async () => {
    const shop = world({ [PICKUP_CART_METADATA_KEY]: "cart_B", note: "n" })
    await underPickupLock(shop.container)("order_1", announce)
    expect(shop.calls).toEqual([`lock ${SPLIT_LOCK_KEY("cart_A")}`, "write", "unlock"])
    expect(shop.metadata()).toMatchObject({ [PICKUP_CART_METADATA_KEY]: "cart_B", note: "n" })
    expect(cancelPendingOn(shop.metadata())).toBe(true)
  })

  it("runs an ordinary order's job without a lock or a mark", async () => {
    const shop = world({ note: "n" })
    await underPickupLock(shop.container)("order_1", announce)
    expect(shop.calls).toEqual([])
  })

  it("says to try again when the pickup order is being made for too long", async () => {
    const shop = world({ [PICKUP_CART_METADATA_KEY]: "cart_B" }, new Error("Timed-out acquiring lock."))
    await expect(underPickupLock(shop.container)("order_1", announce)).rejects.toThrow("próbáld újra")
    expect(shop.calls).not.toContain("write")
  })
})

describe("cancelPendingOn", () => {
  const NOW = new Date("2026-12-26T03:00:00.000Z")
  const marked = (minutesAgo: number) => ({
    [PARENT_CANCEL_METADATA_KEY]: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
  })

  it("holds only for the gap until the order's own cancel is written", () => {
    expect(cancelPendingOn(marked(CANCEL_MARK_MINUTES - 1), NOW)).toBe(true)
    expect(cancelPendingOn(marked(CANCEL_MARK_MINUTES), NOW)).toBe(false)
    expect(cancelPendingOn({}, NOW)).toBe(false)
    expect(cancelPendingOn(null, NOW)).toBe(false)
  })
})
