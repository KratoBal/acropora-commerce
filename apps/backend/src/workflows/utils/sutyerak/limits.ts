import { type CountingRateLimiter, createRateLimiter, type Take } from "../../../api/store/newsletter-subscriptions/rate-limit"
import type { SutyerakLimits } from "./settings"
import type { Visitor } from "./storefront-signature"

const DAY = 24 * 60 * 60 * 1000

/**
 * ONE LIMITER PER NAME AND NUMBERS. The numbers come from the Admin, a limiter has them fixed, and a new limiter for every question would start an empty count where there
 * is no Redis. In Redis the count hangs on the name alone, so changing a number keeps what was already asked.
 */
const limiters = new Map<string, CountingRateLimiter>()
const limiter = (name: string, max: number, windowMs: number): CountingRateLimiter => {
  const id = `${name}:${max}:${windowMs}`
  const found = limiters.get(id) ?? createRateLimiter({ name, max, windowMs })
  limiters.set(id, found)
  return found
}

export type Asked =
  | { allowed: true; left: number; giveBack: () => Promise<void> }
  /** `guest`: this guest is through; `all_guests`: the guests' shared day is through; `customer`: this signed-in customer's day is through */
  | { allowed: false; who: "guest" | "all_guests" | "customer" }

/**
 * MAY THIS QUESTION BE ASKED. The narrowest limit is counted first: a guest who is through, asking on and on, then costs the shared limits nothing. A question a wider limit
 * refuses is given back to the narrower ones, so the guest does not pay for somebody else's crowd.
 *
 * `giveBack` returns the ASKER's try only, for a question that got no answer. The other limits keep it: they hold the cost, and a failed call can cost too. For a customer
 * that is a second count of their day, at twice the number.
 */
export const mayAsk = async (visitor: Visitor, customerId: string | undefined, limits: SutyerakLimits): Promise<Asked> => {
  const asker = customerId
    ? ([
        ["customer", "sutyerak-customer", customerId, limits.customerDaily, DAY],
        ["customer", "sutyerak-customer-sent", customerId, limits.customerDaily * 2, DAY],
      ] as const)
    : ([
        ["guest", "sutyerak-guest", visitor.visitor, limits.guestQuestions, limits.guestDays * DAY],
        ["guest", "sutyerak-address", visitor.address, limits.addressDaily, DAY],
        ["all_guests", "sutyerak-guests", "all", limits.guestsDaily, DAY],
      ] as const)
  const taken: Take[] = []
  for (const [who, name, key, max, windowMs] of asker) {
    const take = await limiter(name, max, windowMs).take(key)
    if (!take.allowed) {
      await Promise.all(taken.map((earlier) => earlier.giveBack()))
      return { allowed: false, who }
    }
    taken.push(take)
  }
  return { allowed: true, left: taken[0]!.left, giveBack: taken[0]!.giveBack }
}
