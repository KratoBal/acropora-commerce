import type { OsRenderResult } from "../os-mail-render"
import {
  type MailRenderFacts,
  type OutboxOperations,
  type OutboxRow,
  deliverThroughOutbox,
  runOutbox,
} from "../outbox-delivery"
import type { MailToSend } from "../prepare"

const T0 = new Date("2026-10-05T20:00:00.000Z")
const RENDERED: OsRenderResult = {
  ok: true,
  subject: "Tárgy",
  html: "<p>Szia</p>",
  text: "Szia",
  customized: false,
}

type Row = OutboxRow & {
  discarded_at?: Date | null
  claimed_until?: Date | null
  next_attempt_at?: Date | null
  last_error?: string | null
}

const fakeOps = (renders: OsRenderResult[] = [RENDERED]) => {
  const rows: Row[] = []
  const sent: MailToSend[] = []
  let clock = T0
  const ops: OutboxOperations & { sendError?: Error } = {
    findByKey: async (key) => rows.find((r) => r.idempotency_key === key) ?? null,
    create: async (row) => {
      const created: Row = {
        ...row,
        id: `wmout_${rows.length + 1}`,
        created_at: clock,
        sent_at: null,
        failure_kind: null,
        alerted_at: null,
      }
      rows.push(created)
      return { ...created }
    },
    update: async (id, changes) => {
      Object.assign(
        rows.find((r) => r.id === id)!,
        changes
      )
    },
    // the module's one conditional statement (modules/webshop-mail-outbox/claim.ts): the same condition on the rows
    claim: async (id) => {
      const row = rows.find((r) => r.id === id)
      if (!row || row.sent_at || row.discarded_at || (row.claimed_until && row.claimed_until > clock)) return false
      row.claimed_until = new Date(clock.getTime() + 5 * 60_000)
      return true
    },
    stateOf: async (id) => {
      const row = rows.find((r) => r.id === id)
      return row ? { sent_at: row.sent_at, discarded_at: row.discarded_at ?? null } : null
    },
    loadCommon: jest.fn(async () => ({
      customer_name: "Próba Vevő",
      order_created_at: "2026-10-05T19:00:00.000Z",
      locale: "hu" as const,
      order_view_url: null,
    })),
    render: jest.fn(async () => renders.shift() ?? RENDERED),
    send: async (mail) => {
      if (ops.sendError) throw ops.sendError
      sent.push(mail)
    },
    now: () => clock,
  }
  return {
    ops,
    rows,
    sent,
    tick: (minutes: number) => (clock = new Date(clock.getTime() + minutes * 60_000)),
  }
}

const mail = (key = "order-status:order_42:h1"): MailToSend & { render: MailRenderFacts } =>
  ({
    to: "vevo@example.test",
    template: "order-status-confirmed",
    trigger: "order-status:h1",
    idempotency_key: key,
    resource_id: "order_42",
    content: {
      subject: "beépített",
      html: "<p>beépített</p>",
      text: "beépített",
    },
    render: {
      template: "order-status-confirmed",
      facts: { order: { id: "order_42", display_id: 42 } },
    },
  }) as never

describe("deliverThroughOutbox", () => {
  it("stores the common facts with the builder's, renders, and sends the OS's text under the mail's own key", async () => {
    const { ops, rows, sent } = fakeOps()
    expect(await deliverThroughOutbox(mail(), ops)).toEqual({ sent: true })
    expect(ops.render).toHaveBeenCalledWith({
      template: "order-status-confirmed",
      facts_version: 1,
      facts: {
        customer_name: "Próba Vevő",
        order_created_at: "2026-10-05T19:00:00.000Z",
        locale: "hu",
        order_view_url: null,
        order: { id: "order_42", display_id: 42 },
      },
    })
    expect(sent).toEqual([
      {
        to: "vevo@example.test",
        template: "order-status-confirmed",
        trigger: "order-status:h1",
        idempotency_key: "order-status:order_42:h1",
        resource_id: "order_42",
        content: { subject: "Tárgy", html: "<p>Szia</p>", text: "Szia" },
      },
    ])
    expect(rows[0]).toMatchObject({
      attempts: 1,
      sent_at: T0,
      failure_kind: null,
      last_error: null,
    })
  })

  it("a mail that brings its own common facts (no order behind it) is not read from an order", async () => {
    const { ops } = fakeOps()
    const common = { customer_name: "Kiss Anna", order_created_at: null, locale: "en" as const, order_view_url: null }
    await deliverThroughOutbox({ ...mail("newsletter-confirm:nlsub_1:ab"), resource_id: "nlsub_1", common }, ops)
    expect(ops.loadCommon).not.toHaveBeenCalled()
    expect((ops.render as jest.Mock).mock.calls[0][0].facts).toEqual({
      ...common,
      order: { id: "order_42", display_id: 42 },
    })
  })

  it("a mail already sent is not rendered or sent again", async () => {
    const { ops, sent } = fakeOps()
    await deliverThroughOutbox(mail(), ops)
    expect(await deliverThroughOutbox(mail(), ops)).toEqual({ sent: true })
    expect(ops.render).toHaveBeenCalledTimes(1)
    expect(sent).toHaveLength(1)
  })

  it("an OS that cannot render now queues the mail: no built-in text goes, the next try is due in 2 minutes", async () => {
    const { ops, rows, sent } = fakeOps([{ ok: false, kind: "transient", message: "Az OS nem válaszolt időben." }])
    expect(await deliverThroughOutbox(mail(), ops)).toEqual({
      sent: false,
      queued: true,
      reason: "Az OS nem válaszolt időben.",
    })
    expect(sent).toEqual([])
    expect(rows[0]).toMatchObject({
      attempts: 1,
      sent_at: null,
      failure_kind: "transient",
      last_error: "Az OS nem válaszolt időben.",
      next_attempt_at: new Date(T0.getTime() + 2 * 60_000),
    })
  })

  it("a waiting mail fired again gets no second row: the same row is tried", async () => {
    const { ops, rows, sent } = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), ops)
    expect(await deliverThroughOutbox(mail(), ops)).toEqual({ sent: true })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ attempts: 2, failure_kind: null })
    expect(sent).toHaveLength(1)
  })

  it("a template the OS cannot render is not retried on a timer", async () => {
    const { ops, rows } = fakeOps([{ ok: false, kind: "permanent", message: "Ismeretlen változó: {{x}}" }])
    await deliverThroughOutbox(mail(), ops)
    expect(rows[0]).toMatchObject({
      failure_kind: "permanent",
      next_attempt_at: null,
      last_error: "Ismeretlen változó: {{x}}",
    })
  })

  it("a failing mail provider queues the mail on the transient cadence instead of throwing", async () => {
    const { ops, rows } = fakeOps()
    ops.sendError = new Error("provider down")
    const result = await deliverThroughOutbox(mail(), ops)
    expect(result).toEqual({
      sent: false,
      queued: true,
      reason: "A levél küldése nem sikerült: provider down",
    })
    expect(rows[0]).toMatchObject({
      attempts: 1,
      sent_at: null,
      failure_kind: "transient",
      next_attempt_at: new Date(T0.getTime() + 2 * 60_000),
    })
  })
})

describe("runOutbox", () => {
  const job = (f: ReturnType<typeof fakeOps>, reported: OutboxRow[]) => ({
    ...f.ops,
    due: async (now: Date) =>
      f.rows.filter((r) => !r.sent_at && r.failure_kind === "transient" && r.next_attempt_at! <= now),
    unsentToReport: async () => f.rows.filter((r) => !r.sent_at && !r.alerted_at),
    report: (row: OutboxRow) => reported.push(row),
  })

  it("tries the due rows and sends what the OS now renders", async () => {
    const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), f.ops)
    f.tick(2)
    const reported: OutboxRow[] = []
    expect(await runOutbox(job(f, reported))).toEqual({
      tried: 1,
      sent: 1,
      reported: 0,
    })
    expect(f.sent).toHaveLength(1)
    expect(reported).toEqual([])
  })

  it("a mail discarded after the pass read it is not rendered and not sent (card ca2459bd)", async () => {
    const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), f.ops)
    f.tick(2)
    const reported: OutboxRow[] = []
    const pass = job(f, reported)
    const readDue = pass.due
    // the colleague discards between the job's read of its due rows and the job's own try
    pass.due = async (now) => {
      const rows = await readDue(now)
      f.rows[0].discarded_at = now
      return rows
    }
    const renderedBefore = (f.ops.render as jest.Mock).mock.calls.length
    expect((await runOutbox(pass)).sent).toBe(0)
    expect(f.sent).toHaveLength(0)
    expect((f.ops.render as jest.Mock).mock.calls.length).toBe(renderedBefore)
    expect(f.rows[0].sent_at).toBeNull()
  })

  it("the try claims the row BEFORE it renders and clears the claim with the write that records the result (card 25590f0f)", async () => {
    const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), f.ops)
    // after the failed first try the claim is gone with the write of the failure
    expect(f.rows[0].claimed_until).toBeNull()
    f.tick(2)
    let claimedDuringRender: Date | null | undefined
    ;(f.ops.render as jest.Mock).mockImplementationOnce(async () => {
      claimedDuringRender = f.rows[0].claimed_until
      return RENDERED
    })
    expect((await runOutbox(job(f, []))).sent).toBe(1)
    expect(claimedDuringRender).toBeInstanceOf(Date)
    expect(f.rows[0]).toMatchObject({ claimed_until: null })
    expect(f.rows[0].sent_at).not.toBeNull()
  })

  it("a row another attempt holds is left to it: no render, no send, no write", async () => {
    const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), f.ops)
    f.tick(2)
    f.rows[0].claimed_until = new Date(f.ops.now().getTime() + 60_000)
    const renderedBefore = (f.ops.render as jest.Mock).mock.calls.length
    expect((await runOutbox(job(f, []))).sent).toBe(0)
    expect((f.ops.render as jest.Mock).mock.calls.length).toBe(renderedBefore)
    expect(f.sent).toHaveLength(0)
    expect(f.rows[0].attempts).toBe(1)
  })

  it("a claim that ran out (a crashed attempt) no longer holds the row: it is tried again", async () => {
    const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), f.ops)
    f.tick(2)
    f.rows[0].claimed_until = new Date(f.ops.now().getTime() - 1000)
    expect((await runOutbox(job(f, []))).sent).toBe(1)
    expect(f.sent).toHaveLength(1)
  })

  it("a failing mail provider clears the claim too, so the next pass can take the row", async () => {
    const f = fakeOps()
    f.ops.sendError = new Error("provider down")
    await deliverThroughOutbox(mail(), f.ops)
    expect(f.rows[0]).toMatchObject({ failure_kind: "transient", claimed_until: null })
  })

  // barracuda's note on #935: an exception left the row held for the whole claim
  describe("an exception inside the attempt", () => {
    const failUpdates = (f: ReturnType<typeof fakeOps>, shouldFail: (changes: Record<string, unknown>) => boolean) => {
      const real = f.ops.update
      f.ops.update = async (id, changes) => {
        if (shouldFail(changes as Record<string, unknown>)) throw new Error("db write failed")
        return real(id, changes)
      }
    }

    it("a render that throws lets the claim go and the caller still gets the exception; nothing is sent", async () => {
      const f = fakeOps()
      ;(f.ops.render as jest.Mock).mockImplementationOnce(async () => {
        throw new Error("render exploded")
      })
      await expect(deliverThroughOutbox(mail(), f.ops)).rejects.toThrow("render exploded")
      expect(f.rows[0]).toMatchObject({ claimed_until: null, attempts: 0 })
      expect(f.sent).toHaveLength(0)
    })

    it("a write of the failure that throws lets the claim go too, and the exception is the write's", async () => {
      const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
      // the failure's own write (it carries attempts) fails; the release (only claimed_until) goes through
      failUpdates(f, (changes) => "attempts" in changes)
      await expect(deliverThroughOutbox(mail(), f.ops)).rejects.toThrow("db write failed")
      expect(f.rows[0]).toMatchObject({ claimed_until: null, attempts: 0 })
    })

    it("when the release fails as well (the database is down) the ORIGINAL exception comes out and the claim runs out on its own", async () => {
      const f = fakeOps()
      ;(f.ops.render as jest.Mock).mockImplementationOnce(async () => {
        throw new Error("render exploded")
      })
      failUpdates(f, () => true)
      await expect(deliverThroughOutbox(mail(), f.ops)).rejects.toThrow("render exploded")
      expect(f.rows[0]!.claimed_until).toBeInstanceOf(Date)
    })

    it("after the mail has gone out the claim is NOT let go when the write of sent_at throws (the mail is out: held, no discard and no second attempt, for the claim's length only)", async () => {
      const f = fakeOps()
      failUpdates(f, (changes) => "sent_at" in changes)
      await expect(deliverThroughOutbox(mail(), f.ops)).rejects.toThrow("db write failed")
      expect(f.sent).toHaveLength(1)
      expect(f.rows[0]!.sent_at).toBeNull()
      expect(f.rows[0]!.claimed_until).toBeInstanceOf(Date)
    })
  })

  it("a row that has already gone out meanwhile counts as sent and is not sent twice", async () => {
    const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), f.ops)
    f.tick(2)
    const pass = job(f, [])
    const readDue = pass.due
    pass.due = async (now) => {
      const rows = await readDue(now)
      f.rows[0].sent_at = now
      return rows
    }
    expect((await runOutbox(pass)).sent).toBe(1)
    expect(f.sent).toHaveLength(0)
  })

  it("a row not yet due is left alone", async () => {
    const f = fakeOps([{ ok: false, kind: "transient", message: "5xx" }])
    await deliverThroughOutbox(mail(), f.ops)
    f.tick(1)
    expect(await runOutbox(job(f, []))).toEqual({
      tried: 0,
      sent: 0,
      reported: 0,
    })
  })

  it("a permanent failure is reported at once, and only once", async () => {
    const f = fakeOps([{ ok: false, kind: "permanent", message: "422" }])
    await deliverThroughOutbox(mail(), f.ops)
    const reported: OutboxRow[] = []
    expect((await runOutbox(job(f, reported))).reported).toBe(1)
    expect(f.rows[0].alerted_at).toEqual(T0)
    expect((await runOutbox(job(f, reported))).reported).toBe(0)
    expect(reported).toHaveLength(1)
  })

  it("a transient failure is reported only after an hour unsent", async () => {
    const renders: OsRenderResult[] = Array.from(
      { length: 20 },
      () => ({ ok: false, kind: "transient", message: "5xx" }) as const
    )
    const f = fakeOps(renders)
    await deliverThroughOutbox(mail(), f.ops)
    const reported: OutboxRow[] = []
    f.tick(59)
    expect((await runOutbox(job(f, reported))).reported).toBe(0)
    f.tick(1)
    expect((await runOutbox(job(f, reported))).reported).toBe(1)
  })
})
