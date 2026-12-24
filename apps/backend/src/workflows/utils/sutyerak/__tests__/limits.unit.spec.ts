import { mayAsk } from "../limits"
import type { SutyerakLimits } from "../settings"

/**
 * WHO MAY ASK, counted in memory (no Redis here). Every test has numbers of its own, because a limiter lives as long as its numbers. WHAT TURNS THIS RED: a guest over
 * the ten, a deleted cookie that starts again without end, a shared day that never fills, a guest paying for a question that somebody else's limit refused.
 */
const limits = (over: Partial<SutyerakLimits>): SutyerakLimits => ({ guestQuestions: 10, guestDays: 30, addressDaily: 100, guestsDaily: 500, customerDaily: 50, ...over })
const guest = (visitor: string, address = `address-of-${visitor}`) => ({ visitor, address })

describe("may this question be asked", () => {
  it("a guest: the set number, and it says how many are left", async () => {
    const l = limits({ guestQuestions: 2, guestsDaily: 1001 })
    const answers = [await mayAsk(guest("g1"), undefined, l), await mayAsk(guest("g1"), undefined, l), await mayAsk(guest("g1"), undefined, l)]
    expect(answers.map((a) => (a.allowed ? a.left : a.who))).toEqual([1, 0, "guest"])
    expect((await mayAsk(guest("g2"), undefined, l)).allowed).toBe(true)
  })

  it("a new cookie for every question is stopped by the address", async () => {
    const l = limits({ addressDaily: 3, guestsDaily: 1002 })
    const answers: unknown[] = []
    for (let i = 0; i < 4; i++) {
      const asked = await mayAsk(guest(`uj-${i}`, "egy-cim"), undefined, l)
      answers.push(asked.allowed || asked.who)
    }
    expect(answers).toEqual([true, true, true, "guest"])
  })

  it("the guests' shared day closes for guests, costs the refused guest nothing, and leaves the customers", async () => {
    const l = limits({ guestQuestions: 3, guestsDaily: 1 })
    expect((await mayAsk(guest("k1"), undefined, l)).allowed).toBe(true)
    for (let i = 0; i < 5; i++) expect(await mayAsk(guest("k2"), undefined, l)).toEqual({ allowed: false, who: "all_guests" })
    expect((await mayAsk(guest("k2"), "cus_1", l)).allowed).toBe(true)
    // the refused guest still has all three, once the shared day has room (another number is another limiter, the guest's own count stays)
    const later = await mayAsk(guest("k2"), undefined, { ...l, guestsDaily: 1003 })
    expect(later).toMatchObject({ allowed: true, left: 2 })
  })

  it("a guest who is through does not use up the shared day by asking on", async () => {
    const l = limits({ guestQuestions: 1, guestsDaily: 2, guestDays: 7 })
    await mayAsk(guest("s1"), undefined, l)
    for (let i = 0; i < 20; i++) await mayAsk(guest("s1"), undefined, l)
    expect((await mayAsk(guest("s2"), undefined, l)).allowed).toBe(true)
  })

  it("zero for the guests stops every guest", async () => {
    expect(await mayAsk(guest("n1"), undefined, limits({ guestsDaily: 0 }))).toEqual({ allowed: false, who: "all_guests" })
  })

  it("a signed-in customer has a day of their own, whatever cookie comes with it", async () => {
    const l = limits({ customerDaily: 1 })
    expect((await mayAsk(guest("c1"), "cus_2", l)).allowed).toBe(true)
    expect(await mayAsk(guest("c2"), "cus_2", l)).toEqual({ allowed: false, who: "customer" })
  })

  it("a question without an answer is given back", async () => {
    const l = limits({ guestQuestions: 1, guestsDaily: 1004, guestDays: 9 })
    const first = await mayAsk(guest("v1"), undefined, l)
    if (first.allowed) await first.giveBack()
    expect((await mayAsk(guest("v1"), undefined, l)).allowed).toBe(true)
    expect((await mayAsk(guest("v1"), undefined, l)).allowed).toBe(false)
  })

  it("a customer's questions without an answer are free, up to twice the day's number", async () => {
    const l = limits({ customerDaily: 3 })
    const sent: unknown[] = []
    for (let i = 0; i < 8; i++) {
      const asked = await mayAsk(guest("h1"), "cus_3", l)
      sent.push(asked.allowed ? asked.left : asked.who)
      if (asked.allowed) await asked.giveBack()
    }
    expect(sent).toEqual([2, 2, 2, 2, 2, 2, "customer", "customer"])
    expect((await mayAsk(guest("h1"), "cus_4", l)).allowed).toBe(true)
  })
})
