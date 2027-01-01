import webshopMailOutboxJob from "../../../../jobs/webshop-mail-outbox"
import { POST as discardRoute } from "../../../../api/admin/webshop-mail/outbox/[id]/discard/route"
import { POST as retryRoute } from "../../../../api/admin/webshop-mail/outbox/[id]/retry/route"
import { GET as outboxRoute } from "../../../../api/admin/webshop-mail/outbox/route"
import { AdminGetWebshopMailOutboxParams, AdminPostWebshopMailDiscard } from "../../../../api/admin/webshop-mail/outbox/validators"
import middlewares from "../../../../api/middlewares"
import { CLAIM_SECONDS, claimUnsentMail } from "../../../../modules/webshop-mail-outbox/claim"
import { discardUnsentMail } from "../../../../modules/webshop-mail-outbox/discard"
import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../../../../modules/webshop-mail-outbox"
import {
  deliverShopMail,
  discardWebshopMail,
  displayIdOf,
  requeueWebshopMail,
  runWebshopMailOutbox,
  stuckWebshopMails,
} from "../deliver"
import type { OutboxRow } from "../outbox-delivery"
import type { MailToSend } from "../prepare"

// the guard (acrobot 75952): a shop without `ACROPORA_SHOP_ENV=production` and without a redirect sends nothing; these tests are about the mail itself, so they run as the production shop (the guard has its own tests in `mail-redirect.unit.spec.ts`)
const SHOP_ENV_BEFORE = process.env.ACROPORA_SHOP_ENV
beforeAll(() => {
  process.env.ACROPORA_SHOP_ENV = "production"
})
afterAll(() => {
  if (SHOP_ENV_BEFORE === undefined) delete process.env.ACROPORA_SHOP_ENV
  else process.env.ACROPORA_SHOP_ENV = SHOP_ENV_BEFORE
})

const OS = {
  ACROPORA_SHOP_ENV: "production",
  ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
  ACROPORA_OS_MAIL_RENDER_URL: "https://os.example.test/integrations/webshop-mail/render",
  ACROPORA_OS_MAIL_TOKEN: "proba-token-nem-valodi",
}

type Row = OutboxRow & {
  claimed_until?: Date | null
  next_attempt_at?: Date | null
  last_error?: string | null
}

const world = (orderMetadata?: Record<string, unknown>) => {
  const rows: Row[] = []
  const notifications: Array<Record<string, unknown>> = []
  const warnings: string[] = []
  const outbox = {
    listWebshopMailOutboxes: jest.fn(async (filters: Record<string, unknown>) =>
      rows
        .filter((r) => Object.entries(filters).every(([k, v]) => (r as Record<string, unknown>)[k] === v))
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        .map((r) => ({ ...r }))
    ),
    createWebshopMailOutboxes: jest.fn(async (data: Record<string, unknown>) => {
      const row = {
        id: `wmout_${rows.length + 1}`,
        created_at: new Date(),
        sent_at: null,
        failure_kind: null,
        alerted_at: null,
        discarded_at: null,
        discarded_by: null,
        ...data,
      } as Row
      rows.push(row)
      return { ...row }
    }),
    updateWebshopMailOutboxes: jest.fn(async ({ id, ...changes }: Record<string, unknown>) => {
      Object.assign(
        rows.find((r) => r.id === id)!,
        changes
      )
    }),
    // the module's claim statement (modules/webshop-mail-outbox/claim.ts): the same condition on the rows
    claimUnsentWebshopMail: jest.fn(async (id: string) => {
      const row = rows.find((r) => r.id === id) as (Row & { discarded_at?: Date | null }) | undefined
      if (!row || row.sent_at || row.discarded_at || (row.claimed_until && row.claimed_until > new Date())) return false
      row.claimed_until = new Date(Date.now() + 300_000)
      return true
    }),
    // the module's one conditional statement (modules/webshop-mail-outbox/discard.ts): the same condition on the rows
    discardUnsentWebshopMail: jest.fn(async (id: string, by: string, now: Date) => {
      const row = rows.find((r) => r.id === id) as (Row & { discarded_at?: Date | null }) | undefined
      if (!row || row.sent_at || row.discarded_at || (row.claimed_until && row.claimed_until > new Date())) return false
      Object.assign(row, { discarded_at: now, discarded_by: by, next_attempt_at: null })
      return true
    }),
  }
  const container = {
    resolve: (key: string) => {
      if (key === WEBSHOP_MAIL_OUTBOX_MODULE) return outbox
      if (key === "notification")
        return {
          createNotifications: async (n: Record<string, unknown>) => notifications.push(n),
        }
      if (key === "query")
        return {
          graph: async () => ({
            data: [
              {
                created_at: "2026-10-05T19:00:00.000Z",
                metadata: orderMetadata,
                billing_address: { first_name: "Vevő", last_name: "Próba" },
              },
            ],
          }),
        }
      if (key === "logger")
        return {
          warn: (m: string) => warnings.push(m),
          info: () => {},
          error: () => {},
        }
      throw new Error(`unexpected resolve ${key}`)
    },
  }
  const row = (fields: Partial<Row>): Row => {
    const r = {
      id: `wmout_${rows.length + 1}`,
      template: "order-status-confirmed",
      facts: { order: { display_id: 42 } },
      facts_version: 1,
      to: "vevo@example.test",
      resource_id: "order_42",
      idempotency_key: `k${rows.length + 1}`,
      trigger_type: null,
      attempts: 1,
      created_at: new Date(),
      sent_at: null,
      failure_kind: null,
      alerted_at: null,
      next_attempt_at: null,
      last_error: null,
      discarded_at: null,
      discarded_by: null,
      ...fields,
    } as Row
    rows.push(r)
    return r
  }
  return {
    rows,
    notifications,
    warnings,
    outbox,
    container: container as never,
    row,
  }
}

const mail: MailToSend = {
  to: "vevo@example.test",
  template: "order-status-confirmed",
  trigger: "order-status:h1",
  idempotency_key: "order-status:order_42:h1",
  resource_id: "order_42",
  content: {
    subject: "beépített tárgy",
    html: "<p>beépített</p>",
    text: "beépített",
  },
  render: {
    template: "order-status-confirmed",
    facts: { order: { display_id: 42 } as never },
  },
}

const osAnswers = (status: number, body: unknown) =>
  jest.spyOn(global, "fetch").mockImplementation(async () => ({ status, json: async () => body }) as Response)

afterEach(() => jest.restoreAllMocks())

describe("deliverShopMail", () => {
  it("with the switch off, the built-in text goes as before and the outbox is not touched", async () => {
    const w = world()
    const fetch = osAnswers(200, {})
    expect(await deliverShopMail(w.container, mail, { ACROPORA_SHOP_ENV: "production" })).toEqual({
      sent: true,
    })
    expect(w.notifications).toEqual([
      expect.objectContaining({
        content: mail.content,
        idempotency_key: mail.idempotency_key,
      }),
    ])
    expect(w.outbox.createWebshopMailOutboxes).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  // THE TEST REDIRECT ON THE OUTBOX PATH (acrobot 41809): the OS-rendered mail goes to the redirect
  // address, with the original recipient named, and the outbox row still records it as sent
  it("with the redirect on, the OS-rendered mail goes to the redirect address and names the customer", async () => {
    const w = world()
    osAnswers(200, { subject: "OS tárgy", html: "<p>OS</p>", text: "OS", customized: true })
    const env = { ...OS, ACROPORA_WEBSHOP_MAIL_REDIRECT_TO: "teszt@acropora.hu" }
    expect(await deliverShopMail(w.container, mail, env)).toEqual({ sent: true })
    expect(w.notifications).toHaveLength(1)
    expect(w.notifications[0]).toMatchObject({
      to: "teszt@acropora.hu",
      idempotency_key: mail.idempotency_key,
    })
    expect((w.notifications[0]!.content as { subject: string }).subject).toBe(
      "[TESZT: az eredeti címzett vevo@example.test] OS tárgy"
    )
  })

  it("with an unreadable redirect value, nothing reaches the customer: the mail waits in the outbox with the error", async () => {
    const w = world()
    osAnswers(200, { subject: "OS tárgy", html: "<p>OS</p>", text: "OS", customized: true })
    const env = { ...OS, ACROPORA_WEBSHOP_MAIL_REDIRECT_TO: "nem-cim" }
    const result = await deliverShopMail(w.container, mail, env)
    expect(result).toMatchObject({ sent: false, queued: true })
    expect(w.notifications).toHaveLength(0)
    expect(w.rows[0]).toMatchObject({ sent_at: null })
    expect(String(w.rows[0]!.last_error)).toMatch(/not sent/)
  })

  it("with the switch on, the OS's text goes, through the outbox, with the customer's name in Hungarian order", async () => {
    const w = world()
    const fetch = osAnswers(200, {
      subject: "OS tárgy",
      html: "<p>OS</p>",
      text: "OS",
      customized: true,
    })
    expect(await deliverShopMail(w.container, mail, OS)).toEqual({
      sent: true,
    })
    expect(w.notifications).toEqual([
      expect.objectContaining({
        content: { subject: "OS tárgy", html: "<p>OS</p>", text: "OS" },
        idempotency_key: mail.idempotency_key,
      }),
    ])
    const [url, init] = fetch.mock.calls[0] as [string, { body: string; headers: Record<string, string> }]
    expect(url).toBe(OS.ACROPORA_OS_MAIL_RENDER_URL)
    expect(JSON.parse(init.body)).toEqual({
      template: "order-status-confirmed",
      facts_version: 1,
      facts: {
        customer_name: "Próba Vevő",
        order_created_at: "2026-10-05T19:00:00.000Z",
        locale: "hu",
        order_view_url: null,
        order: { display_id: 42 },
      },
    })
    expect(w.rows[0].sent_at).toBeInstanceOf(Date)
  })

  /*
    THE LANGUAGE THE CUSTOMER ORDERED IN GOES TO THE OS WITH EVERY MAIL (card
    d5c6befd): read from the order's own metadata (`storefront_locale`, set
    from the cart at checkout). An order without the key, or with a value the
    shop does not know, is Hungarian, never a guess.
  */
  it("the facts carry the order's language, and an order without one is Hungarian", async () => {
    const asked = async (metadata?: Record<string, unknown>, english = true) => {
      const w = world(metadata)
      const fetch = osAnswers(200, { subject: "s", html: "<p>h</p>", text: "t", customized: false })
      await deliverShopMail(w.container, mail, english ? { ...OS, ACROPORA_WEBSHOP_MAIL_ENGLISH: "on" } : OS)
      const [, init] = fetch.mock.calls[fetch.mock.calls.length - 1] as [string, { body: string }]
      return JSON.parse(init.body).facts.locale
    }
    expect(await asked({ storefront_locale: "en" })).toBe("en")
    expect(await asked({ storefront_locale: "hu" })).toBe("hu")
    expect(await asked({ egyeb: 1 })).toBe("hu")
    expect(await asked(undefined)).toBe("hu")
    expect(await asked({ storefront_locale: "de" })).toBe("hu")
  })

  /*
    THE GUEST ORDER PAGE'S ADDRESS GOES TO THE OS WITH EVERY MAIL (the "Rendelésem" page, acrobot 43870): from the
    storefront's own https address and the mail's language, so the OS can draw a link in its words. Without the
    address it is null.
  */
  it("the facts carry the guest order page's address, in the mail's language, and null without the storefront's address", async () => {
    const asked = async (metadata: Record<string, unknown> | undefined, env: NodeJS.ProcessEnv) => {
      const w = world(metadata)
      const fetch = osAnswers(200, { subject: "s", html: "<p>h</p>", text: "t", customized: false })
      await deliverShopMail(w.container, mail, env)
      const [, init] = fetch.mock.calls[fetch.mock.calls.length - 1] as [string, { body: string }]
      return JSON.parse(init.body).facts.order_view_url
    }
    const withShop = { ...OS, ACROPORA_STOREFRONT_URL: "https://shop-staging.acropora.hu" }
    expect(await asked(undefined, withShop)).toBe("https://shop-staging.acropora.hu/hu/rendeles-megtekintese")
    expect(await asked({ storefront_locale: "en" }, { ...withShop, ACROPORA_WEBSHOP_MAIL_ENGLISH: "on" })).toBe(
      "https://shop-staging.acropora.hu/en-hu/rendeles-megtekintese"
    )
    // with the English switch off the mail is Hungarian, and so is the page it links to
    expect(await asked({ storefront_locale: "en" }, withShop)).toBe(
      "https://shop-staging.acropora.hu/hu/rendeles-megtekintese"
    )
    expect(await asked(undefined, OS)).toBeNull()
  })

  /*
    THE ASZF AND PRIVACY-NOTICE PAGES' ADDRESSES GO TO THE OS ONLY BEHIND THE FOGYASZTOBARAT SWITCH (acrobot 50140): in the mail's
    language, both or none. The switch is the storefront's `NEXT_PUBLIC_FOGYASZTOBARAT_ENABLED`, exactly `true`. Without it the
    key is ABSENT, so the request to the OS is what it was before.
  */
  it("the facts carry the ASZF and privacy pages' addresses only with the switch exactly on, in the mail's language, and no key without", async () => {
    const asked = async (metadata: Record<string, unknown> | undefined, env: NodeJS.ProcessEnv) => {
      const w = world(metadata)
      const fetch = osAnswers(200, { subject: "s", html: "<p>h</p>", text: "t", customized: false })
      await deliverShopMail(w.container, mail, env)
      const [, init] = fetch.mock.calls[fetch.mock.calls.length - 1] as [string, { body: string }]
      return JSON.parse(init.body).facts
    }
    const on = {
      ...OS,
      ACROPORA_STOREFRONT_URL: "https://shop-staging.acropora.hu",
      NEXT_PUBLIC_FOGYASZTOBARAT_ENABLED: "true",
    }
    expect((await asked(undefined, on)).legal_urls).toEqual({
      aszf: "https://shop-staging.acropora.hu/hu/jogi/aszf",
      adatkezeles: "https://shop-staging.acropora.hu/hu/jogi/adatkezeles",
    })
    expect((await asked({ storefront_locale: "en" }, { ...on, ACROPORA_WEBSHOP_MAIL_ENGLISH: "on" })).legal_urls).toEqual({
      aszf: "https://shop-staging.acropora.hu/en-hu/jogi/aszf",
      adatkezeles: "https://shop-staging.acropora.hu/en-hu/jogi/adatkezeles",
    })
    // CONTROL: the same world with the switch off, or not exactly `true`, or without the storefront's address: no key at all
    for (const off of [
      { ...on, NEXT_PUBLIC_FOGYASZTOBARAT_ENABLED: "false" },
      { ...on, NEXT_PUBLIC_FOGYASZTOBARAT_ENABLED: "1" },
      { ...on, NEXT_PUBLIC_FOGYASZTOBARAT_ENABLED: undefined },
      { ...on, ACROPORA_STOREFRONT_URL: undefined },
    ])
      expect(Object.keys(await asked(undefined, off))).not.toContain("legal_urls")
  })

  /*
    THE ENGLISH SWITCH (card d5c6befd): off by default, so merging this before
    the OS has its English words cannot send a half-English mail. Off, an
    English order is still asked for in Hungarian.
  */
  it("with the English switch off, an English order is asked for in Hungarian", async () => {
    const w = world({ storefront_locale: "en" })
    const fetch = osAnswers(200, { subject: "s", html: "<p>h</p>", text: "t", customized: false })
    await deliverShopMail(w.container, mail, OS)
    const [, init] = fetch.mock.calls[fetch.mock.calls.length - 1] as [string, { body: string }]
    expect(JSON.parse(init.body).facts.locale).toBe("hu")
  })

  it("with the switch on and the OS down, nothing goes: the mail waits", async () => {
    const w = world()
    osAnswers(503, { message: "Karbantartás" })
    expect(await deliverShopMail(w.container, mail, OS)).toEqual({
      sent: false,
      queued: true,
      reason: "Karbantartás",
    })
    expect(w.notifications).toEqual([])
    expect(w.rows[0]).toMatchObject({
      failure_kind: "transient",
      sent_at: null,
    })
  })

  it("a mail without render facts keeps the built-in path even with the switch on", async () => {
    const w = world()
    expect(await deliverShopMail(w.container, { ...mail, render: undefined }, OS)).toEqual({ sent: true })
    expect(w.outbox.createWebshopMailOutboxes).not.toHaveBeenCalled()
  })
})

describe("runWebshopMailOutbox", () => {
  it("tries a due transient row and an abandoned first try, but not a waiting, permanent or fresh one", async () => {
    const w = world()
    const now = Date.now()
    const due = w.row({
      failure_kind: "transient",
      next_attempt_at: new Date(now - 1000),
    })
    w.row({
      failure_kind: "transient",
      next_attempt_at: new Date(now + 60_000),
    })
    w.row({
      failure_kind: "permanent",
      created_at: new Date(now - 10 * 60_000),
    })
    const abandoned = w.row({
      failure_kind: null,
      created_at: new Date(now - 3 * 60_000),
    })
    w.row({ failure_kind: null, created_at: new Date(now - 30_000) })
    osAnswers(200, { subject: "S", html: "<p>H</p>", text: "T" })
    const result = await runWebshopMailOutbox(w.container, OS)
    expect(result.tried).toBe(2)
    expect(result.sent).toBe(2)
    // oldest first: the abandoned try was created before the due one
    expect(w.notifications.map((n) => n.idempotency_key)).toEqual([abandoned.idempotency_key, due.idempotency_key])
  })

  it("does not retry a mail whose event the owner switched off in the meantime (the row stays in the list)", async () => {
    const w = world()
    const now = Date.now()
    const off = w.row({ failure_kind: "transient", next_attempt_at: new Date(now - 1000), template: "order-status-confirmed" })
    const on = w.row({ failure_kind: "transient", next_attempt_at: new Date(now - 1000), template: "order-placed" })
    osAnswers(200, { subject: "S", html: "<p>H</p>", text: "T" })
    const container = {
      resolve: (key: string) =>
        key === "commerce_settings"
          ? { listCommerceSettings: async (f: { key: string }) => (f.key === "mail_event_order_status" ? [{ key: f.key, value: "0" }] : []) }
          : w.container.resolve(key),
    } as never
    const result = await runWebshopMailOutbox(container, OS)
    expect(result.tried).toBe(1)
    expect(w.notifications.map((n) => n.idempotency_key)).toEqual([on.idempotency_key])
    expect(off.idempotency_key).not.toBe(on.idempotency_key)
    // CLOSED, not just skipped (barracuda #1141): the row is discarded with the reason, so turning the event on again later does not send a stale mail
    const closed = w.rows.find((row) => row.id === off.id) as Row & { discarded_at?: Date | null; discarded_by?: string | null }
    expect(closed.discarded_at).toBeTruthy()
    expect(closed.discarded_by).toBe("event_off")
    expect(closed.sent_at).toBeNull()
    // the owner turns the event on again: the closed row does not go out
    const back = {
      resolve: (key: string) =>
        key === "commerce_settings" ? { listCommerceSettings: async () => [] } : w.container.resolve(key),
    } as never
    await runWebshopMailOutbox(back, OS)
    expect(w.notifications.map((n) => n.idempotency_key)).toEqual([on.idempotency_key])
  })

  it("a reset link that would arrive dead is closed and said in the log, not sent; a younger one and any other mail go", async () => {
    const w = world()
    const now = Date.now()
    const due = { failure_kind: "transient", next_attempt_at: new Date(now - 1000) }
    const old = w.row({ ...due, template: "password-reset", created_at: new Date(now - 12.1 * 60_000) })
    const young = w.row({ ...due, template: "password-reset", created_at: new Date(now - 11.9 * 60_000) })
    const other = w.row({ ...due, template: "order-placed", created_at: new Date(now - 30 * 60_000) })
    osAnswers(200, { subject: "S", html: "<p>H</p>", text: "T" })
    const result = await runWebshopMailOutbox(w.container, { ...OS, ACROPORA_PASSWORD_RESET_MAIL: "on" })
    expect(result.sent).toBe(2)
    expect(w.notifications.map((n) => n.idempotency_key).sort()).toEqual([young.idempotency_key, other.idempotency_key].sort())
    const closed = w.rows.find((row) => row.id === old.id) as Row & { discarded_by?: string | null }
    expect([closed.sent_at, closed.discarded_by]).toEqual([null, "link_expired"])
    const line = w.warnings.filter((message) => message.includes("NOT sent"))
    expect(line).toHaveLength(1)
    expect(line[0]).toContain(old.id)
    expect(line[0]).not.toMatch(/@|token/)
  })

  it("reports a stuck mail once, in the log, with the OS's words", async () => {
    const w = world()
    w.row({
      failure_kind: "permanent",
      last_error: "Ismeretlen változó: {{kupon}}",
    })
    await runWebshopMailOutbox(w.container, OS)
    await runWebshopMailOutbox(w.container, OS)
    expect(w.warnings).toHaveLength(1)
    expect(w.warnings[0]).toContain("Ismeretlen változó: {{kupon}}")
    expect(w.rows[0].alerted_at).toBeInstanceOf(Date)
  })
})

describe("the outbox job", () => {
  it("does nothing with the switch off", async () => {
    const w = world()
    const env = process.env
    process.env = { ...env, ACROPORA_WEBSHOP_MAIL_RENDERER: "" }
    try {
      await webshopMailOutboxJob(w.container)
    } finally {
      process.env = env
    }
    expect(w.outbox.listWebshopMailOutboxes).not.toHaveBeenCalled()
  })
})

describe("the stuck mails (GET /admin/webshop-mail/outbox?stuck=true)", () => {
  it("lists permanent, config and hour-old unsent mails, newest first, paged; count is all of them", async () => {
    const w = world()
    const now = new Date("2026-10-05T22:00:00.000Z")
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000)
    w.row({
      failure_kind: "transient",
      created_at: minutesAgo(90),
      facts: { shipped: { display_id: 7 } },
    })
    w.row({
      failure_kind: "permanent",
      created_at: minutesAgo(5),
      last_error: "422",
      facts: { orders: [{ display_id: 8 }] },
    })
    w.row({ failure_kind: "config", created_at: minutesAgo(3) })
    w.row({ failure_kind: "transient", created_at: minutesAgo(10) })
    w.row({
      failure_kind: null,
      created_at: minutesAgo(120),
      sent_at: minutesAgo(119),
    })

    const all = await stuckWebshopMails(w.container, { limit: 50, offset: 0 }, now)
    expect(all.count).toBe(3)
    expect(all.items.map((i) => i.id)).toEqual(["wmout_3", "wmout_2", "wmout_1"])
    expect(all.items[1]).toEqual({
      id: "wmout_2",
      template: "order-status-confirmed",
      display_id: 8,
      resource_id: "order_42",
      to: "vevo@example.test",
      attempts: 1,
      failure_kind: "permanent",
      last_error: "422",
      created_at: minutesAgo(5).toISOString(),
      next_attempt_at: null,
      alerted_at: null,
    })
    const page = await stuckWebshopMails(w.container, { limit: 1, offset: 1 }, now)
    expect(page).toEqual({
      count: 3,
      items: [expect.objectContaining({ id: "wmout_2" })],
    })
  })

  it("the query: stuck=true is required, the page is bounded, nothing else is accepted", () => {
    expect(AdminGetWebshopMailOutboxParams.parse({ stuck: "true" })).toEqual({
      stuck: "true",
      limit: 50,
      offset: 0,
    })
    expect(AdminGetWebshopMailOutboxParams.safeParse({}).success).toBe(false)
    expect(AdminGetWebshopMailOutboxParams.safeParse({ stuck: "false" }).success).toBe(false)
    expect(AdminGetWebshopMailOutboxParams.safeParse({ stuck: "true", limit: "101" }).success).toBe(false)
    expect(AdminGetWebshopMailOutboxParams.safeParse({ stuck: "true", sent: "true" }).success).toBe(false)
  })

  it("the route is validated and answers { items, count }", async () => {
    const route = (middlewares.routes ?? []).find((r) => r.matcher === "/admin/webshop-mail/outbox")
    expect(route?.middlewares).toHaveLength(1)
    const w = world()
    w.row({ failure_kind: "permanent" })
    const json = jest.fn()
    await outboxRoute(
      {
        scope: w.container,
        validatedQuery: { stuck: "true", limit: 50, offset: 0 },
      } as never,
      { json } as never
    )
    expect(json).toHaveBeenCalledWith({
      count: 1,
      items: [expect.objectContaining({ id: "wmout_1" })],
    })
  })

  it("the display number is found in every template's facts", () => {
    expect(displayIdOf({ order: { display_id: 1 } })).toBe(1)
    expect(displayIdOf({ shipped: { display_id: 2 } })).toBe(2)
    expect(displayIdOf({ refund: { display_id: 3 } })).toBe(3)
    expect(displayIdOf({ orders: [{ display_id: 4 }, { display_id: 5 }] })).toBe(4)
    expect(displayIdOf({})).toBeNull()
  })
})

describe("the retry (POST /admin/webshop-mail/outbox/:id/retry)", () => {
  it("puts a stuck mail back in line: due now, reportable again", async () => {
    const w = world()
    const now = new Date("2026-10-05T22:00:00.000Z")
    w.row({
      failure_kind: "permanent",
      alerted_at: new Date("2026-10-05T21:00:00.000Z"),
      last_error: "422",
    })
    const result = await requeueWebshopMail(w.container, "wmout_1", now)
    expect(result).toEqual({
      status: "requeued",
      item: expect.objectContaining({
        id: "wmout_1",
        failure_kind: "transient",
        next_attempt_at: now.toISOString(),
        alerted_at: null,
      }),
    })
    expect(w.rows[0]).toMatchObject({
      failure_kind: "transient",
      next_attempt_at: now,
      alerted_at: null,
    })
  })

  it("a password letter whose link has expired is not put back, and the colleague is told why; a fresh one is", async () => {
    const w = world()
    w.row({ template: "password-reset", failure_kind: "permanent", created_at: new Date(Date.now() - 20 * 60_000) })
    w.row({ template: "password-reset", failure_kind: "permanent", created_at: new Date(Date.now() - 60_000) })
    const before = JSON.stringify(w.rows[0])
    const res = { status: jest.fn(), json: jest.fn() }
    res.status.mockReturnValue(res)
    await retryRoute({ scope: w.container, params: { id: "wmout_1" } } as never, res as never)
    expect(res.status).toHaveBeenCalledWith(409)
    expect(res.json).toHaveBeenCalledWith({ message: expect.stringContaining("már lejárt") })
    expect(JSON.stringify(w.rows[0])).toBe(before)
    expect(await requeueWebshopMail(w.container, "wmout_2")).toMatchObject({ status: "requeued" })
  })

  it("answers 404 and 409 with a Hungarian message, and 200 with the row", async () => {
    const w = world()
    w.row({ failure_kind: null, sent_at: new Date() })
    w.row({ failure_kind: "permanent" })
    const call = async (id: string) => {
      const res = {
        statusCode: 200,
        body: undefined as unknown,
        status: jest.fn(),
        json: jest.fn(),
      }
      res.status.mockImplementation((code: number) => ((res.statusCode = code), res))
      res.json.mockImplementation((body: unknown) => (res.body = body))
      await retryRoute({ scope: w.container, params: { id } } as never, res as never)
      return res
    }
    expect(await call("wmout_9")).toMatchObject({
      statusCode: 404,
      body: { message: "Nincs ilyen levél a webshop levél-sorában." },
    })
    expect(await call("wmout_1")).toMatchObject({
      statusCode: 409,
      body: { message: "Ez a levél már kiment, nem kell újra sorba tenni." },
    })
    expect(await call("wmout_2")).toMatchObject({
      statusCode: 200,
      body: expect.objectContaining({
        id: "wmout_2",
        failure_kind: "transient",
      }),
    })
  })
})

describe("the discard (POST /admin/webshop-mail/outbox/:id/discard, card ab9a3cff)", () => {
  const WHO = "Teszt Elek (user_1)"

  it("throws a stuck mail away: who and when on the row, no next attempt, the row stays", async () => {
    const w = world()
    const now = new Date("2026-12-03T09:30:00.000Z")
    w.row({ failure_kind: "permanent", last_error: "Hibás kérés: facts.reset_url: tiszta https cím kell" })
    const result = await discardWebshopMail(w.container, "wmout_1", WHO, now)
    expect(result).toEqual({ status: "discarded", item: expect.objectContaining({ id: "wmout_1", template: "order-status-confirmed" }) })
    expect(w.rows).toHaveLength(1)
    expect(w.rows[0]).toMatchObject({ discarded_at: now, discarded_by: WHO, next_attempt_at: null, sent_at: null })
  })

  it("a discarded mail is never listed, never reported and never sent: not by the job, not by the list, not in the count", async () => {
    const w = world()
    const now = Date.now()
    // a permanent one (stuck), a transient one that is due, and an abandoned first try: all would be picked or listed
    w.row({ failure_kind: "permanent", created_at: new Date(now - 10 * 60_000) })
    w.row({ failure_kind: "transient", next_attempt_at: new Date(now - 1000) })
    w.row({ failure_kind: null, created_at: new Date(now - 3 * 60_000) })
    expect((await stuckWebshopMails(w.container, { limit: 50, offset: 0 })).count).toBeGreaterThanOrEqual(1)
    for (const id of ["wmout_1", "wmout_2", "wmout_3"]) await discardWebshopMail(w.container, id, WHO, new Date(now))
    osAnswers(200, { subject: "S", html: "<p>H</p>", text: "T" })
    const result = await runWebshopMailOutbox(w.container, OS)
    expect(result.tried).toBe(0)
    expect(w.notifications).toEqual([])
    // (the list's own warning about the newsletter source is the fixture's, not a report of a mail)
    expect(w.warnings.filter((line) => line.startsWith("Webshop mail"))).toEqual([])
    expect(await stuckWebshopMails(w.container, { limit: 50, offset: 0 })).toEqual({ items: [], count: 0 })
  })

  it("a mail that has gone out cannot be thrown away, a discarded one is not discarded twice (the first colleague stays), an unknown one is not found", async () => {
    const w = world()
    w.row({ sent_at: new Date() })
    w.row({ failure_kind: "permanent" })
    expect(await discardWebshopMail(w.container, "wmout_1", WHO)).toEqual({ status: "sent" })
    expect(await discardWebshopMail(w.container, "wmout_9", WHO)).toEqual({ status: "not_found" })
    await discardWebshopMail(w.container, "wmout_2", WHO, new Date("2026-12-03T09:30:00.000Z"))
    expect(await discardWebshopMail(w.container, "wmout_2", "Másik Kolléga (user_2)")).toEqual({ status: "discarded_already" })
    expect(w.rows[1]!.discarded_by).toBe(WHO)
    expect(w.rows[0]).toMatchObject({ discarded_at: null, discarded_by: null })
  })

  it("the route: 404, 409 for a sent and for a discarded one, 200 with the row", async () => {
    const w = world()
    w.row({ sent_at: new Date() })
    w.row({ failure_kind: "permanent" })
    const call = async (id: string) => {
      const res = { statusCode: 200, body: undefined as unknown, status: jest.fn(), json: jest.fn() }
      res.status.mockImplementation((code: number) => ((res.statusCode = code), res))
      res.json.mockImplementation((body: unknown) => (res.body = body))
      await discardRoute({ scope: w.container, params: { id }, validatedBody: { discarded_by: WHO } } as never, res as never)
      return res
    }
    expect(await call("wmout_9")).toMatchObject({ statusCode: 404, body: { message: "Nincs ilyen levél a webshop levél-sorában." } })
    expect(await call("wmout_1")).toMatchObject({ statusCode: 409, body: { message: "Ez a levél már kiment, nem lehet elvetni." } })
    expect(await call("wmout_2")).toMatchObject({ statusCode: 200, body: expect.objectContaining({ id: "wmout_2" }) })
    expect(await call("wmout_2")).toMatchObject({ statusCode: 409, body: { message: "Ezt a levelet már elvetették." } })
  })

  it("the body needs the colleague (a short, non-blank line), nothing else is accepted, and the route is validated", () => {
    expect(AdminPostWebshopMailDiscard.parse({ discarded_by: "  Teszt Elek (u1) " })).toEqual({ discarded_by: "Teszt Elek (u1)" })
    expect(AdminPostWebshopMailDiscard.safeParse({}).success).toBe(false)
    expect(AdminPostWebshopMailDiscard.safeParse({ discarded_by: "   " }).success).toBe(false)
    expect(AdminPostWebshopMailDiscard.safeParse({ discarded_by: "x".repeat(201) }).success).toBe(false)
    expect(AdminPostWebshopMailDiscard.safeParse({ discarded_by: "x", extra: 1 }).success).toBe(false)
    const route = (middlewares.routes ?? []).find((r) => r.matcher === "/admin/webshop-mail/outbox/:id/discard")
    expect(JSON.stringify(route)).toContain("POST")
    expect(route?.middlewares).toHaveLength(1)
  })

  // barracuda's note on #930 (acrobot 65428): the write is ONE conditional statement, so the gap between the read and the write is closed
  it("a mail that goes out between the read and the write is not discarded: nothing is written and the answer says it has gone", async () => {
    const w = world()
    w.row({ failure_kind: "permanent" })
    // the job sends it after the function's read and before the write: the conditional statement finds sent_at set
    ;(w.outbox.discardUnsentWebshopMail as jest.Mock).mockImplementationOnce(async () => {
      w.rows[0]!.sent_at = new Date()
      return false
    })
    expect(await discardWebshopMail(w.container, "wmout_1", WHO)).toEqual({ status: "sent" })
    expect(w.rows[0]).toMatchObject({ discarded_at: null, discarded_by: null })
  })

  it("two colleagues at once: the second finds it already discarded and the first stays on the row", async () => {
    const w = world()
    w.row({ failure_kind: "permanent" })
    ;(w.outbox.discardUnsentWebshopMail as jest.Mock).mockImplementationOnce(async () => {
      Object.assign(w.rows[0]!, { discarded_at: new Date("2026-12-03T09:00:00.000Z"), discarded_by: "Első Kolléga (u1)" })
      return false
    })
    expect(await discardWebshopMail(w.container, "wmout_1", WHO)).toEqual({ status: "discarded_already" })
    expect(w.rows[0]).toMatchObject({ discarded_by: "Első Kolléga (u1)" })
  })

  it("the module's statement is ONE conditional update: unsent, not discarded, not deleted, by id; true only when a row changed", async () => {
    const calls: Array<[string, unknown[]]> = []
    const knex = (rows: unknown[]) => ({
      raw: async (sql: string, bindings?: unknown[]) => (calls.push([sql, bindings ?? []]), { rows }),
    })
    const now = new Date("2026-12-03T09:30:00.000Z")
    expect(await discardUnsentMail(knex([{ id: "wmout_1" }]), "wmout_1", WHO, now)).toBe(true)
    expect(await discardUnsentMail(knex([]), "wmout_1", WHO, now)).toBe(false)
    expect(calls).toHaveLength(2)
    const [sql, bindings] = calls[0]!
    const flat = sql.replace(/\s+/g, " ")
    expect(flat).toContain("update webshop_mail_outbox")
    expect(flat).toContain("where id = ? and sent_at is null and discarded_at is null and deleted_at is null")
    // a mail the job holds is not discarded (card 25590f0f); a claim that ran out no longer holds it
    expect(flat).toContain("and (claimed_until is null or claimed_until <= now())")
    expect(flat).toContain("returning id")
    expect(flat).toContain("next_attempt_at = null")
    expect(bindings).toEqual([now, WHO, "wmout_1"])
  })
  // card 25590f0f: the window #932 left open
  it("a mail the outbox job holds is not discarded: nothing is written, the answer says it is going out now, and the route answers 409", async () => {
    const w = world()
    w.row({ failure_kind: "transient" })
    w.rows[0]!.claimed_until = new Date(Date.now() + 60_000)
    expect(await discardWebshopMail(w.container, "wmout_1", WHO)).toEqual({ status: "in_flight" })
    expect(w.rows[0]).toMatchObject({ discarded_at: null, discarded_by: null })
    const res = { statusCode: 200, body: undefined as unknown, status: jest.fn(), json: jest.fn() }
    res.status.mockImplementation((code: number) => ((res.statusCode = code), res))
    res.json.mockImplementation((body: unknown) => (res.body = body))
    await discardRoute({ scope: w.container, params: { id: "wmout_1" }, validatedBody: { discarded_by: WHO } } as never, res as never)
    expect(res).toMatchObject({ statusCode: 409, body: { message: expect.stringContaining("éppen most megy ki") } })
  })

  it("once the claim has run out the mail can be discarded again", async () => {
    const w = world()
    w.row({ failure_kind: "transient" })
    w.rows[0]!.claimed_until = new Date(Date.now() - 1000)
    expect(await discardWebshopMail(w.container, "wmout_1", WHO)).toMatchObject({ status: "discarded" })
  })

  it("the claim statement is ONE conditional update: unsent, not discarded, not deleted, not held by a live claim, by id, on the database's clock; true only when a row changed", async () => {
    const calls: Array<[string, unknown[]]> = []
    const knex = (rows: unknown[]) => ({
      raw: async (sql: string, bindings?: unknown[]) => (calls.push([sql, bindings ?? []]), { rows }),
    })
    expect(await claimUnsentMail(knex([{ id: "wmout_1" }]), "wmout_1")).toBe(true)
    expect(await claimUnsentMail(knex([]), "wmout_1", 60)).toBe(false)
    const flat = calls[0]![0].replace(/\s+/g, " ")
    expect(flat).toContain("update webshop_mail_outbox")
    expect(flat).toContain("claimed_until = now() + (? * interval '1 second')")
    expect(flat).toContain("where id = ? and sent_at is null and discarded_at is null and deleted_at is null")
    expect(flat).toContain("and (claimed_until is null or claimed_until <= now())")
    expect(flat).toContain("returning id")
    expect(calls[0]![1]).toEqual([CLAIM_SECONDS, "wmout_1"])
    expect(calls[1]![1]).toEqual([60, "wmout_1"])
  })
})

