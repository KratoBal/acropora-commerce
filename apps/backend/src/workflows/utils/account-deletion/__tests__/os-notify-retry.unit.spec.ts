import { retryOsNotices } from "../os-notify-retry"

/**
 * THE OS NOTICES SENT AGAIN (barracuda 76187, 2). What must fail: a pending notice not sent; a sent one not marked (it would be sent forever);
 * a failed or skipped one marked (it would be lost).
 */
describe("retryOsNotices", () => {
  it("sends every pending notice, marks only the ones the OS had", async () => {
    const log: string[] = []
    const answers: Record<string, "sent" | "failed" | "skipped"> = { cus_a: "sent", cus_b: "failed", cus_c: "skipped" }
    const report = await retryOsNotices(
      {
        pending: async (limit) => {
          log.push(`pending ${limit}`)
          return ["cus_a", "cus_b", "cus_c"]
        },
        notify: async (id) => {
          log.push(`notify ${id}`)
          return answers[id]!
        },
        mark: async (id) => {
          log.push(`mark ${id}`)
        },
      },
      new Date("2026-12-17T16:00:00.000Z"),
      50
    )
    expect(log).toEqual(["pending 50", "notify cus_a", "mark cus_a", "notify cus_b", "notify cus_c"])
    expect(report).toEqual({ pending: 3, sent: 1, failed: 1, skipped: 1 })
  })
})
