import { deadlineStep } from "../deadlines"
import { LINK_DAYS, linkExpiresAt } from "../payment-link"
import type { StoredOrderPayment } from "../state"

const budapest = (at: Date) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest", dateStyle: "short", timeStyle: "medium" }).format(at)

describe("how long a link lives", () => {
  it.each([
    ["sent in the morning", "2027-01-02T05:19:00Z", "2027-01-08 23:59:59"],
    ["sent a minute before midnight", "2027-01-02T22:59:00Z", "2027-01-08 23:59:59"],
    ["sent just after Budapest midnight, still the day before in UTC", "2027-01-02T23:30:00Z", "2027-01-09 23:59:59"],
    ["the week the clock goes forward", "2027-03-24T09:00:00Z", "2027-03-30 23:59:59"],
    ["the week the clock goes back", "2027-10-27T09:00:00Z", "2027-11-02 23:59:59"],
    ["ending on the day the clock goes forward", "2027-03-22T09:00:00Z", "2027-03-28 23:59:59"],
    ["ending on the day the clock goes back", "2027-10-25T09:00:00Z", "2027-10-31 23:59:59"],
  ])("%s", (_when, sentAt, until) => {
    const expiresAt = linkExpiresAt(new Date(sentAt))
    expect(budapest(expiresAt)).toBe(until)
    // the very next millisecond is the next day
    expect(budapest(new Date(expiresAt.getTime() + 1)).slice(11)).toBe("00:00:00")
  })

  it("the unpaid order is not closed before the last day is over", () => {
    expect(LINK_DAYS).toBe(6)
    const sentAt = new Date("2027-01-02T05:19:00Z")
    const stored = {
      state: "reminded",
      link: { sent_at: sentAt.toISOString(), expires_at: linkExpiresAt(sentAt).toISOString(), reminded_at: sentAt.toISOString() },
    } as unknown as StoredOrderPayment
    // 8 January, 23:59 in Budapest
    expect(deadlineStep(stored, new Date("2027-01-08T22:59:00Z"))).toBeNull()
    expect(deadlineStep(stored, new Date("2027-01-08T23:00:00Z"))).toBe("expire")
  })
})
