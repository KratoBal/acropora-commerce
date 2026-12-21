import { POST as forward } from "../[id]/forward/route"
import { TEST_MAIL_RETENTION_DAYS, purgeCollectedMails } from "../../../../jobs/test-mail-retention"

/*
  THE COLLECTOR'S FORWARD AND RETENTION (acrobot 76657, task teszt-levelgyujto-commerce, second PR). WHAT TURNS THIS RED: a forward
  reaching the real recipient or any address but the redirect one; a forward without a redirect address sent anyway (it must be
  refused); a forward on the production shop; a repeated forward folded into the first by the notification module's key; a purge on
  the production shop, with a cutoff other than 30 days, or one that stops after the first batch.
*/
const ROW = {
  id: "tmail_1",
  created_at: "2026-12-18T11:00:00.000Z",
  template: "order-placed",
  trigger_type: "order-placed",
  resource_type: "order",
  resource_id: "order_1",
  to: "vevo@example.hu",
  subject: "Rendelés visszaigazolás",
  text: "Szöveg",
  html: "<p>Szöveg</p>",
}

const withEnv = async <T>(env: NodeJS.ProcessEnv, run: () => Promise<T>): Promise<T> => {
  const previous = process.env
  process.env = { ...env }
  try {
    return await run()
  } finally {
    process.env = previous
  }
}

const scope = () => {
  const sent: Array<Record<string, unknown>> = []
  const resolve = (key: string) => {
    if (key === "test_mail") return { listTestMails: async (f: Record<string, unknown>) => (f.id === "tmail_1" ? [ROW] : []) }
    if (key === "notification") return { createNotifications: async (n: Record<string, unknown>) => void sent.push(n) }
    throw new Error(`not in this test: ${key}`)
  }
  return { sent, scope: { resolve } }
}

describe("POST /admin/test-mails/:id/forward", () => {
  const TEST = { ACROPORA_WEBSHOP_MAIL_REDIRECT_TO: "teszt@acropora.hu" }

  it("goes to the redirect address only, marked with the real recipient, a fresh key each time", async () => {
    const { sent, scope: s } = scope()
    let body: unknown
    const res = { json: (b: unknown) => void (body = b) }
    await withEnv(TEST, () => forward({ scope: s, params: { id: "tmail_1" } } as never, res as never))
    await withEnv(TEST, () => forward({ scope: s, params: { id: "tmail_1" } } as never, res as never))
    expect(body).toEqual({ forwarded: true })
    expect(sent).toHaveLength(2)
    for (const n of sent) {
      expect(n.to).toBe("teszt@acropora.hu")
      expect((n.content as { subject: string }).subject).toBe("[TESZT: az eredeti címzett vevo@example.hu] Rendelés visszaigazolás")
    }
    expect(sent[0].idempotency_key).not.toBe(sent[1].idempotency_key)
    expect(String(sent[0].idempotency_key)).toMatch(/^test-mail-forward:tmail_1:/)
    // not the order's id: the order history must not show a forward as a mail the customer got (barracuda 76858)
    expect(sent[0].resource_id).toBe("tmail_1")
  })

  it("without a redirect address it is refused, nothing is sent", async () => {
    const { sent, scope: s } = scope()
    await expect(withEnv({}, () => forward({ scope: s, params: { id: "tmail_1" } } as never, {} as never))).rejects.toMatchObject({
      type: "not_allowed",
    })
    expect(sent).toHaveLength(0)
  })

  it("404 on the production shop and for an unknown id; nothing is sent", async () => {
    const { sent, scope: s } = scope()
    await expect(
      withEnv({ ...TEST, ACROPORA_SHOP_ENV: "production" }, () => forward({ scope: s, params: { id: "tmail_1" } } as never, {} as never))
    ).rejects.toMatchObject({ type: "not_found" })
    await expect(withEnv(TEST, () => forward({ scope: s, params: { id: "nincs" } } as never, {} as never))).rejects.toMatchObject({
      type: "not_found",
    })
    expect(sent).toHaveLength(0)
  })
})

describe("the 30-day retention job", () => {
  it("deletes every row older than 30 days, batch after batch; nothing on the production shop", async () => {
    const now = new Date("2026-12-31T00:00:00Z")
    const asked: unknown[] = []
    const deleted: string[][] = []
    let batches = [["a", "b"], ["c"], []]
    const container = {
      resolve: () => ({
        listTestMails: async (filters: Record<string, unknown>) => (asked.push(filters), batches.shift()!.map((id) => ({ id }))),
        deleteTestMails: async (ids: string[]) => void deleted.push(ids),
      }),
    }
    expect(await purgeCollectedMails(container as never, now, {})).toBe(3)
    expect(TEST_MAIL_RETENTION_DAYS).toBe(30)
    expect(asked[0]).toEqual({ created_at: { $lt: new Date("2026-12-01T00:00:00Z") } })
    expect(deleted).toEqual([["a", "b"], ["c"]])
    batches = [["x"]]
    const untouched = { resolve: () => { throw new Error("the production shop has no collector") } }
    expect(await purgeCollectedMails(untouched as never, now, { ACROPORA_SHOP_ENV: "production" })).toBe(0)
  })
})
